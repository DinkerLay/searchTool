import { BrowserWindow, session } from 'electron'
import { storeManager } from '../../store/store'
import { BrowserRunResult, SearchAction, SearchEngineId } from '../core/types'
import { hasCaptchaText } from './waiters'
import { writeSearchArtifact } from './artifacts'
import { browserViewManager } from './BrowserViewManager'

export interface BrowserRunnerOptions {
  timeoutMs?: number
  requestId: string
  proxyMode?: 'system' | 'none'
}

export class BrowserRunner {
  async run(args: {
    engine: SearchEngineId
    action: SearchAction
    url: string
    extractorScript: string
    resultSelector: string
    noResultsSelector?: string
    captchaSelector?: string
    options: BrowserRunnerOptions
  }): Promise<BrowserRunResult> {
    const startedAt = Date.now()
    const timeoutMs = args.options.timeoutMs || 30000
    const partition = `persist:search-${args.engine}`
    const searchSession = session.fromPartition(partition)
    const proxyMode = args.options.proxyMode || storeManager.getConfig().oauthProxyMode || 'system'

    const showWindow = process.env.SEARCH_BROWSER_VIEW === 'window' || process.env.SEARCH_E2E_HEADFUL === '1'
    const win = new BrowserWindow({
      width: 1280,
      height: 900,
      show: showWindow,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true,
        partition,
        javascript: true,
      },
    })

    browserViewManager.update({
      active: true,
      engine: args.engine,
      action: args.action,
      url: args.url,
      status: 'loading',
      message: 'Loading search page',
    })

    try {
      if (proxyMode === 'none') {
        await searchSession.setProxy({ mode: 'direct' })
      } else {
        await searchSession.setProxy({ mode: 'system' })
      }

      await searchSession.setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
      )

      const resolvedProxy = await searchSession.resolveProxy(args.url).catch(() => '')
      browserViewManager.update({
        engine: args.engine,
        action: args.action,
        url: args.url,
        proxyMode,
        resolvedProxy,
        message: resolvedProxy ? `Using proxy: ${resolvedProxy}` : 'Using system network settings',
      })

      await Promise.race([
        win.loadURL(args.url),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Search page navigation timeout')), timeoutMs)),
      ])

      if (showWindow) {
        await browserViewManager.attachDebugWindow(win, args.url)
      }

      browserViewManager.update({
        engine: args.engine,
        action: args.action,
        status: 'waiting',
        message: 'Waiting for search results',
        url: win.webContents.getURL(),
      })

      const waitResult = await this.waitForPageState(win, {
        resultSelector: args.resultSelector,
        noResultsSelector: args.noResultsSelector,
        captchaSelector: args.captchaSelector,
        timeoutMs,
      })

      if (waitResult === 'captcha') {
        const html = await win.webContents.executeJavaScript('document.documentElement.outerHTML')
        const screenshot = await win.webContents.capturePage().then(img => img.toPNG()).catch(() => undefined)
        const artifact = await writeSearchArtifact({
          engine: args.engine,
          action: args.action,
          requestId: args.options.requestId,
          html,
          screenshot,
        })
        browserViewManager.update({
          engine: args.engine,
          action: args.action,
          url: win.webContents.getURL(),
          status: 'captcha',
          message: 'Captcha detected',
        })
        return {
          ok: false,
          url: args.url,
          finalUrl: win.webContents.getURL(),
          html,
          screenshotPath: artifact.screenshotPath,
          error: { code: 'captcha', message: 'captcha detected' },
          tookMs: Date.now() - startedAt,
        }
      }

      if (waitResult === 'no_results') {
        browserViewManager.update({
          engine: args.engine,
          action: args.action,
          url: win.webContents.getURL(),
          status: 'no_results',
          message: 'No results found',
        })
      }

      let rawResults: unknown[] = []
      try {
        rawResults = await win.webContents.executeJavaScript(args.extractorScript)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        browserViewManager.update({
          engine: args.engine,
          action: args.action,
          url: win.webContents.getURL(),
          status: 'extract_error',
          message,
        })
        return {
          ok: false,
          url: args.url,
          finalUrl: win.webContents.getURL(),
          error: { code: 'extract_error', message },
          tookMs: Date.now() - startedAt,
        }
      }

      const html = await win.webContents.executeJavaScript('document.documentElement.outerHTML').catch(() => undefined)
      const screenshot = await win.webContents.capturePage().then(img => img.toPNG()).catch(() => undefined)
      const artifact = await writeSearchArtifact({
        engine: args.engine,
        action: args.action,
        requestId: args.options.requestId,
        html,
        screenshot,
        results: rawResults,
      })

      browserViewManager.update({
        engine: args.engine,
        action: args.action,
        status: 'done',
        message: `Extracted ${rawResults.length} results`,
        url: win.webContents.getURL(),
      })

      return {
        ok: true,
        url: args.url,
        finalUrl: win.webContents.getURL(),
        html,
        screenshotPath: artifact.screenshotPath,
        results: rawResults,
        tookMs: Date.now() - startedAt,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const finalUrl = win.webContents.getURL()
      const isCaptcha = this.looksLikeCaptcha(finalUrl, message)
      browserViewManager.update({
        engine: args.engine,
        action: args.action,
        url: finalUrl,
        status: isCaptcha ? 'captcha' : 'navigation_error',
        message,
      })
      return {
        ok: false,
        url: args.url,
        finalUrl,
        error: {
          code: isCaptcha ? 'captcha' : message.toLowerCase().includes('timeout') ? 'timeout' : 'navigation_error',
          message,
        },
        tookMs: Date.now() - startedAt,
      }
    } finally {
      if (!showWindow && !win.isDestroyed()) {
        win.destroy()
      }
      browserViewManager.update({ active: false })
    }
  }

  private async waitForPageState(
    win: BrowserWindow,
    options: {
      resultSelector: string
      noResultsSelector?: string
      captchaSelector?: string
      timeoutMs: number
    }
  ): Promise<'results' | 'captcha' | 'no_results' | 'timeout'> {
    const startedAt = Date.now()
    while (Date.now() - startedAt < options.timeoutMs) {
      const state = await win.webContents.executeJavaScript(`
        (() => {
          const text = document.body ? document.body.innerText : '';
          const hasResult = Boolean(document.querySelector(${JSON.stringify(options.resultSelector)}));
          const hasNoResults = ${options.noResultsSelector ? `Boolean(document.querySelector(${JSON.stringify(options.noResultsSelector)}))` : 'false'};
          const hasCaptchaSelector = ${options.captchaSelector ? `Boolean(document.querySelector(${JSON.stringify(options.captchaSelector)}))` : 'false'};
          return { text, hasResult, hasNoResults, hasCaptchaSelector };
        })()
      `).catch(() => ({ text: '', hasResult: false, hasNoResults: false, hasCaptchaSelector: false }))

      if (state.hasCaptchaSelector || hasCaptchaText(state.text || '')) {
        return 'captcha'
      }
      if (state.hasResult) {
        return 'results'
      }
      if (state.hasNoResults) {
        return 'no_results'
      }
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    return 'timeout'
  }

  private looksLikeCaptcha(url: string, message: string): boolean {
    const text = `${url} ${message}`.toLowerCase()
    return text.includes('captcha') || text.includes('checkcaptchafast') || text.includes('verify')
  }
}

export const browserRunner = new BrowserRunner()

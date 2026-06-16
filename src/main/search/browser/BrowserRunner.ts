import { BrowserWindow, session, type Session } from 'electron'
import { storeManager } from '../../store/store'
import { BrowserRunResult, SearchAction, SearchEngineId } from '../core/types'
import { hasCaptchaText } from './waiters'
import { writeSearchArtifact } from './artifacts'
import { browserViewManager } from './BrowserViewManager'
import { buildDuckDuckGoAnomalyProbeUrl, isDuckDuckGoAnomalyResponse } from '../engines/duckduckgo/anomaly'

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
    let navigationError: Error | null = null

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
      partition,
      proxyMode,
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

      win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return
        navigationError = new Error(
          `Search page navigation failed (${errorCode})${errorDescription ? `: ${errorDescription}` : ''}${validatedURL ? ` [${validatedURL}]` : ''}`
        )
      })

      void win.loadURL(args.url).catch(error => {
        navigationError = error instanceof Error ? error : new Error(String(error))
      })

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
        allowReadableFallback: this.allowsReadableFallback(args.engine, args.action),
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

      if (waitResult === 'timeout') {
        const finalUrl = win.webContents.getURL()
        const duckDuckGoCaptcha = await this.detectDuckDuckGoCaptcha(searchSession, args.url, args.engine)
        const duckDuckGoTimeoutBlock = !duckDuckGoCaptcha
          && this.looksLikeDuckDuckGoBlock(args.engine, args.url, navigationError?.message || '')

        if (duckDuckGoCaptcha || duckDuckGoTimeoutBlock) {
          const message = duckDuckGoCaptcha?.message || 'DuckDuckGo likely requires human verification or is blocking automated access.'
          browserViewManager.update({
            engine: args.engine,
            action: args.action,
            url: finalUrl || args.url,
            status: 'captcha',
            message,
          })
          return {
            ok: false,
            url: args.url,
            finalUrl: finalUrl || args.url,
            error: { code: 'captcha', message },
            tookMs: Date.now() - startedAt,
          }
        }

        const message = navigationError?.message || 'Browser search page did not become readable within timeout'
        browserViewManager.update({
          engine: args.engine,
          action: args.action,
          url: finalUrl,
          status: 'timeout',
          message,
        })
        return {
          ok: false,
          url: args.url,
          finalUrl,
          error: { code: 'timeout', message },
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
      allowReadableFallback?: boolean
    }
  ): Promise<'results' | 'captcha' | 'no_results' | 'readable' | 'timeout'> {
    const startedAt = Date.now()
    while (Date.now() - startedAt < options.timeoutMs) {
      const state = await win.webContents.executeJavaScript(`
        (() => {
          const readyState = document.readyState || 'loading';
          const body = document.body;
          const text = body ? body.innerText : '';
          const hasResult = Boolean(document.querySelector(${JSON.stringify(options.resultSelector)}));
          const hasNoResults = ${options.noResultsSelector ? `Boolean(document.querySelector(${JSON.stringify(options.noResultsSelector)}))` : 'false'};
          const hasCaptchaSelector = ${options.captchaSelector ? `Boolean(document.querySelector(${JSON.stringify(options.captchaSelector)}))` : 'false'};
          return {
            readyState,
            text,
            textLength: text.trim().length,
            childElementCount: body ? body.childElementCount : 0,
            hasResult,
            hasNoResults,
            hasCaptchaSelector
          };
        })()
      `).catch(() => ({
        readyState: 'loading',
        text: '',
        textLength: 0,
        childElementCount: 0,
        hasResult: false,
        hasNoResults: false,
        hasCaptchaSelector: false,
      }))

      if (state.hasCaptchaSelector || hasCaptchaText(state.text || '')) {
        return 'captcha'
      }
      if (state.hasResult) {
        return 'results'
      }
      if (state.hasNoResults) {
        return 'no_results'
      }
      if (
        options.allowReadableFallback &&
        Date.now() - startedAt >= 1500 &&
        state.readyState !== 'loading' &&
        (state.textLength > 0 || state.childElementCount > 0)
      ) {
        return 'readable'
      }
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    return 'timeout'
  }

  private allowsReadableFallback(engine: SearchEngineId, action: SearchAction): boolean {
    return engine === 'duckduckgo' && action === 'search'
  }

  private async detectDuckDuckGoCaptcha(
    searchSession: Session,
    url: string,
    engine: SearchEngineId,
  ): Promise<{ message: string } | null> {
    if (engine !== 'duckduckgo') {
      return null
    }

    try {
      const probeUrl = buildDuckDuckGoAnomalyProbeUrl(url)
      const response = await searchSession.fetch(probeUrl, {
        method: 'GET',
        headers: {
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          accept: '*/*',
        },
      })
      const body = await response.text()
      if (!isDuckDuckGoAnomalyResponse(body)) {
        return null
      }
      return {
        message: 'DuckDuckGo requires human verification before Search can continue.',
      }
    } catch {
      return null
    }
  }

  private looksLikeCaptcha(url: string, message: string): boolean {
    const text = `${url} ${message}`.toLowerCase()
    return text.includes('captcha') || text.includes('checkcaptchafast') || text.includes('verify')
  }

  private looksLikeDuckDuckGoBlock(engine: SearchEngineId, url: string, message: string): boolean {
    if (engine !== 'duckduckgo') {
      return false
    }

    const text = `${url} ${message}`.toLowerCase()
    return text.includes('duckduckgo.com')
      && (text.includes('err_timed_out') || text.includes('timeout'))
  }
}

export const browserRunner = new BrowserRunner()

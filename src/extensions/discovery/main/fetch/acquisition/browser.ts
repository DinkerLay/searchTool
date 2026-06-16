import { BrowserWindow, session } from 'electron'

import { browserViewManager } from '../../../../../main/search/browser/BrowserViewManager.ts'
import { hasCaptchaText } from '../../../../../main/search/browser/waiters.ts'
import { buildCaptchaEnvelope, type CaptchaEnvelope } from '../../../shared/captcha.ts'
import { createBrowserExtractionSnapshot, type BrowserPageSnapshot } from '../browserSnapshot.ts'
import type { DiscoveryFetchResponse } from '../contracts.ts'
import { extractFetchContentFromHtml } from '../extractor.ts'
import { runInteractionPolicies, type BrowserInteractionContext } from '../interaction/index.ts'
import { isBrowserPageReadyForExtraction, type DiscoveryFetchRequest } from '../request.ts'
import { matchSiteRule } from '../sites/index.ts'
import { DISCOVERY_FETCH_USER_AGENT } from './http.ts'

export const DISCOVERY_FETCH_BROWSER_PARTITION = 'persist:discovery-fetch-browser'

const BROWSER_READINESS_SCRIPT = `(${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: false })`
const BROWSER_EXTRACTION_SCRIPT = `(${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: true })`
const BROWSER_SCRIPT_TIMEOUT_MS = 4000

export type DiscoveryBrowserAcquisitionResult = DiscoveryFetchResponse | CaptchaEnvelope

function hasHtmlSnapshot(snapshot: BrowserPageSnapshot | null | undefined): snapshot is BrowserPageSnapshot {
  return Boolean(snapshot && typeof snapshot.html === 'string')
}

function delay(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs))
}

async function safeExecuteJavaScript<T>(
  webContents: {
    executeJavaScript: (code: string) => Promise<T>
    isDestroyed?: () => boolean
    getURL?: () => string
  },
  code: string,
  fallback: T,
  timeoutMs = BROWSER_SCRIPT_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.resolve()
        .then(() => {
          if (typeof webContents.isDestroyed === 'function' && webContents.isDestroyed()) {
            throw new Error('webContents destroyed before script evaluation')
          }
          return webContents.executeJavaScript(code)
        })
        .catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs)
      }),
    ])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

function createBrowserInteractionContext(webContents: {
  executeJavaScript: (code: string) => Promise<any>
}): BrowserInteractionContext {
  return {
    async clickMatchingText(labels) {
      return webContents.executeJavaScript(`(() => {
        const labels = ${JSON.stringify(labels)};
        const normalize = (value) => (value || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        const isVisible = (node) => {
          if (!(node instanceof HTMLElement)) return false;
          const style = window.getComputedStyle(node);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        };
        const candidates = Array.from(document.querySelectorAll('button, [role="button"], a, summary, input[type="button"], input[type="submit"]'));
        const clicked = [];
        for (const label of labels) {
          const normalizedLabel = normalize(label);
          const target = candidates.find((node) => {
            const textValue = node instanceof HTMLInputElement
              ? node.value
              : node.textContent || node.getAttribute('aria-label') || '';
            const normalizedText = normalize(textValue);
            return normalizedText === normalizedLabel || normalizedText.includes(normalizedLabel);
          });
          if (!target || !isVisible(target) || target.hasAttribute('disabled')) {
            continue;
          }
          if (typeof target.click === 'function') {
            target.click();
          }
          clicked.push(label);
        }
        return clicked;
      })()`)
    },
    async clickSelectors(selectors) {
      return webContents.executeJavaScript(`(() => {
        const selectors = ${JSON.stringify(selectors)};
        const clicked = [];
        for (const selector of selectors) {
          const target = document.querySelector(selector);
          if (!(target instanceof HTMLElement) || target.hasAttribute('disabled')) {
            continue;
          }
          const style = window.getComputedStyle(target);
          if (style.display === 'none' || style.visibility === 'hidden') {
            continue;
          }
          if (typeof target.click === 'function') {
            target.click();
          }
          clicked.push(selector);
        }
        return clicked;
      })()`)
    },
    async scrollViewport() {
      return webContents.executeJavaScript(`(() => {
        const root = document.scrollingElement || document.documentElement || document.body;
        if (!root) return false;
        const before = root.scrollTop;
        const delta = Math.max(window.innerHeight * 0.85, 640);
        window.scrollBy(0, delta);
        if (root.scrollTop === before) {
          root.scrollTop = before + delta;
        }
        return Math.abs(root.scrollTop - before) > 8;
      })()`)
    },
    async wait(timeoutMs = 400) {
      await delay(timeoutMs)
    },
  }
}

function updateFetchBrowserView(partial: {
  active?: boolean
  url?: string
  partition?: string
  status?: string
  message?: string
  proxyMode?: 'system' | 'none'
  resolvedProxy?: string
}): void {
  browserViewManager.update('fetch', {
    ...partial,
    engine: 'fetch',
    action: 'read',
  })
}

export async function acquireFetchViaBrowser(request: DiscoveryFetchRequest): Promise<DiscoveryBrowserAcquisitionResult> {
  const browserSession = session.fromPartition(DISCOVERY_FETCH_BROWSER_PARTITION)
  await browserSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })
  await browserSession.setUserAgent(DISCOVERY_FETCH_USER_AGENT)

  const resolvedProxy = await browserSession.resolveProxy(request.url).catch(() => '')

  updateFetchBrowserView({
    active: true,
    url: request.url,
    partition: DISCOVERY_FETCH_BROWSER_PARTITION,
    proxyMode: request.proxyMode,
    resolvedProxy,
    status: 'loading',
    message: 'Loading page for browser extraction',
  })

  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      partition: DISCOVERY_FETCH_BROWSER_PARTITION,
      javascript: true,
    },
  })

  try {
    let navigationError: Error | null = null
    win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return
      navigationError = new Error(
        `Browser fetch navigation failed (${errorCode})${errorDescription ? `: ${errorDescription}` : ''}${validatedURL ? ` [${validatedURL}]` : ''}`,
      )
    })
    void win.loadURL(request.url).catch((error) => {
      navigationError = error instanceof Error ? error : new Error(String(error))
    })

    const startedAt = Date.now()
    const interactionContext = createBrowserInteractionContext(win.webContents)
    const interactionActionsTaken: string[] = []
    const executedInteractionIds = new Set<string>()
    let latestSnapshot: BrowserPageSnapshot = {
      readyState: 'loading',
      href: request.url,
      title: '',
      contentType: 'text/html',
      textLength: 0,
      text: '',
      html: '',
    }

    updateFetchBrowserView({
      status: 'waiting',
      message: 'Waiting for readable DOM',
      url: request.url,
    })

    while (Date.now() - startedAt < request.timeoutMs) {
      const state = await safeExecuteJavaScript<BrowserPageSnapshot>(
        win.webContents,
        BROWSER_READINESS_SCRIPT,
        {
          readyState: 'loading',
          href: win.webContents.getURL() || request.url,
          title: '',
          contentType: 'text/html',
          textLength: 0,
          text: '',
          html: '',
        },
      )

      latestSnapshot = state

      if (hasCaptchaText(state.text || '')) {
        updateFetchBrowserView({
          status: 'captcha',
          message: 'Captcha detected',
          url: win.webContents.getURL() || request.url,
        })
        return buildCaptchaEnvelope({
          engine: 'fetch',
          action: 'read',
          verifyUrl: win.webContents.getURL() || request.url,
          verifyPartition: DISCOVERY_FETCH_BROWSER_PARTITION,
          verifyProxyMode: request.proxyMode,
          message: 'Human verification required before the page content can be fetched.',
        })
      }

      const extractionState = state.readyState === 'loading'
        ? null
        : await safeExecuteJavaScript<BrowserPageSnapshot | null>(
          win.webContents,
          BROWSER_EXTRACTION_SCRIPT,
          null,
        )
      const interactionSnapshot = hasHtmlSnapshot(extractionState) ? extractionState : state
      const siteRule = matchSiteRule(interactionSnapshot.href || request.url)
      const interactionActions = await runInteractionPolicies(
        interactionSnapshot,
        interactionContext,
        {
          hints: siteRule?.interactionHints,
          executedPolicyIds: executedInteractionIds,
        },
      )

      if (interactionActions.length > 0) {
        interactionActionsTaken.push(...interactionActions)
        updateFetchBrowserView({
          status: 'interacting',
          message: `Applied ${interactionActions.join(', ')}`,
          url: interactionSnapshot.href || win.webContents.getURL() || request.url,
        })
        await delay(500)
        continue
      }

      if (isBrowserPageReadyForExtraction(interactionSnapshot)) {
        if (hasHtmlSnapshot(extractionState)) {
          latestSnapshot = extractionState
          updateFetchBrowserView({
            status: 'extracting',
            message: 'Readable DOM detected; extracting content',
            url: extractionState.href || state.href || win.webContents.getURL() || request.url,
          })
          break
        }

        if (navigationError) {
          throw navigationError
        }

        updateFetchBrowserView({
          status: 'extracting',
          message: 'Readable DOM detected; extracting content',
          url: state.href || win.webContents.getURL() || request.url,
        })
        await delay(500)
        continue
      }

      if (navigationError) {
        throw navigationError
      }

      await delay(500)
    }

    if (!isBrowserPageReadyForExtraction(latestSnapshot)) {
      if (navigationError) {
        throw navigationError
      }
      throw new Error(`Browser fetch page did not become readable within ${request.timeoutMs}ms`)
    }

    if (!hasHtmlSnapshot(latestSnapshot)) {
      throw new Error(`Browser fetch page became readable but HTML extraction did not succeed within ${request.timeoutMs}ms`)
    }

    const finalSnapshot = await safeExecuteJavaScript<BrowserPageSnapshot | null>(
      win.webContents,
      BROWSER_EXTRACTION_SCRIPT,
      latestSnapshot,
    )
    if (!hasHtmlSnapshot(finalSnapshot)) {
      throw new Error(`Browser fetch page became readable but HTML extraction did not succeed within ${request.timeoutMs}ms`)
    }
    const finalUrl = finalSnapshot.href || win.webContents.getURL() || request.url
    const html = finalSnapshot.html
    const contentType = finalSnapshot.contentType || 'text/html'
    const text = finalSnapshot.text || latestSnapshot.text || ''

    if (hasCaptchaText(`${finalUrl}\n${text}\n${html}`)) {
      updateFetchBrowserView({
        status: 'captcha',
        message: 'Captcha detected',
        url: finalUrl,
      })
      return buildCaptchaEnvelope({
        engine: 'fetch',
        action: 'read',
        verifyUrl: finalUrl,
        verifyPartition: DISCOVERY_FETCH_BROWSER_PARTITION,
        verifyProxyMode: request.proxyMode,
        message: 'Human verification required before the page content can be fetched.',
      })
    }

    const parsed = extractFetchContentFromHtml({
      html,
      url: finalUrl,
      mode: request.mode,
      format: request.format,
      maxChars: request.maxChars,
      includeLinks: request.includeLinks,
      includeImages: request.includeImages,
    })

    updateFetchBrowserView({
      status: 'done',
      message: 'Browser extraction complete',
      url: finalUrl,
    })

    return {
      ok: true,
      url: request.url,
      final_url: finalUrl,
      content_type: contentType,
      fetch_method: 'browser',
      actions_taken: ['acquire:browser', ...interactionActionsTaken, 'extract:shadow-dom'],
      ...parsed,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const normalizedMessage = message.toLowerCase()
    updateFetchBrowserView({
      status: normalizedMessage.includes('timeout')
        || normalizedMessage.includes('did not become readable within')
        || normalizedMessage.includes('did not succeed within')
        ? 'timeout'
        : 'navigation_error',
      message,
      url: win.webContents.getURL() || request.url,
    })
    throw error
  } finally {
    if (!win.isDestroyed()) {
      win.destroy()
    }
    updateFetchBrowserView({ active: false })
  }
}

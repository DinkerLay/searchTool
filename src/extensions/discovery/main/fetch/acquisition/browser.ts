import { BrowserWindow, session } from 'electron'

import { browserViewManager } from '../../../../../main/search/browser/BrowserViewManager.ts'
import { hasCaptchaText } from '../../../../../main/search/browser/waiters.ts'
import { buildCaptchaEnvelope, type CaptchaEnvelope } from '../../../shared/captcha.ts'
import { createBrowserExtractionSnapshot } from '../browserSnapshot.ts'
import type { DiscoveryFetchResponse } from '../contracts.ts'
import { extractFetchContentFromHtml } from '../extractor.ts'
import { isBrowserPageReadyForExtraction, type DiscoveryFetchRequest } from '../request.ts'
import { DISCOVERY_FETCH_USER_AGENT } from './http.ts'

export const DISCOVERY_FETCH_BROWSER_PARTITION = 'persist:discovery-fetch-browser'

const BROWSER_READINESS_SCRIPT = `(${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: false })`
const BROWSER_EXTRACTION_SCRIPT = `(${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: true })`

interface BrowserExtractionSnapshot {
  readyState?: string
  href?: string
  title?: string
  contentType?: string
  textLength: number
  text: string
  html?: string
}

export type DiscoveryBrowserAcquisitionResult = DiscoveryFetchResponse | CaptchaEnvelope

function hasHtmlSnapshot(snapshot: BrowserExtractionSnapshot | null | undefined): snapshot is BrowserExtractionSnapshot & { html: string } {
  return Boolean(snapshot && typeof snapshot.html === 'string')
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
    void win.loadURL(request.url).catch((error) => {
      navigationError = error instanceof Error ? error : new Error(String(error))
    })

    const startedAt = Date.now()
    let latestSnapshot: BrowserExtractionSnapshot = {
      textLength: 0,
      text: '',
    }

    updateFetchBrowserView({
      status: 'waiting',
      message: 'Waiting for readable DOM',
      url: request.url,
    })

    while (Date.now() - startedAt < request.timeoutMs) {
      const state = await win.webContents.executeJavaScript(BROWSER_READINESS_SCRIPT)
        .catch(() => ({ readyState: 'loading', textLength: 0, text: '' }))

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

      if (isBrowserPageReadyForExtraction(state)) {
        const extractionState = await win.webContents.executeJavaScript(BROWSER_EXTRACTION_SCRIPT)
          .catch(() => null)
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
        await new Promise(resolve => setTimeout(resolve, 500))
        continue
      }

      if (navigationError) {
        throw navigationError
      }

      await new Promise(resolve => setTimeout(resolve, 500))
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

    const finalSnapshot = await win.webContents.executeJavaScript(BROWSER_EXTRACTION_SCRIPT)
      .catch(() => latestSnapshot)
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
      actions_taken: ['acquire:browser', 'extract:shadow-dom'],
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

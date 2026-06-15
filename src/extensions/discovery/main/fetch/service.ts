import { BrowserWindow, session } from 'electron'

import { hasCaptchaText } from '../../../../main/search/browser/waiters'
import { buildCaptchaEnvelope } from '../../shared/captcha'
import { extractFetchContentFromHtml } from './extractor'
import { DiscoveryFetchRequest, shouldFallbackToBrowser } from './request'

const FETCH_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

export interface DiscoveryFetchResponse {
  ok?: boolean
  url: string
  final_url: string
  title?: string
  site_name?: string
  published_at?: string
  byline?: string
  excerpt?: string
  markdown?: string
  text?: string
  html?: string
  links?: Array<{ text: string; url: string }>
  content_type?: string
  fetch_method: 'http' | 'browser'
}

export class DiscoveryFetchService {
  async fetch(request: DiscoveryFetchRequest): Promise<DiscoveryFetchResponse | ReturnType<typeof buildCaptchaEnvelope>> {
    const httpResult = await this.fetchViaHttp(request)
    if ('reason' in httpResult) {
      return httpResult
    }

    if (request.render === 'browser' || shouldFallbackToBrowser({
      render: request.render,
      contentType: httpResult.contentType,
      textLength: httpResult.extracted.text?.length || 0,
      html: httpResult.rawHtml,
    })) {
      return this.fetchViaBrowser(request)
    }

    return httpResult.extracted
  }

  private async fetchViaHttp(request: DiscoveryFetchRequest): Promise<{
    rawHtml: string
    contentType: string
    extracted: DiscoveryFetchResponse
  } | ReturnType<typeof buildCaptchaEnvelope>> {
    const fetchSession = session.fromPartition('persist:discovery-fetch-http')
    await fetchSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })

    const response = await fetchSession.fetch(request.url, {
      method: 'GET',
      headers: {
        'user-agent': FETCH_USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    })

    const finalUrl = response.url || request.url
    const contentType = response.headers.get('content-type') || ''
    const rawHtml = await response.text()

    if (hasCaptchaText(`${finalUrl}\n${rawHtml}`)) {
      return buildCaptchaEnvelope({
        engine: 'fetch',
        action: 'read',
        verifyUrl: finalUrl,
        message: 'Human verification required before the page content can be fetched.',
      })
    }

    const parsed = extractFetchContentFromHtml({
      html: rawHtml,
      url: finalUrl,
      mode: request.mode,
      format: request.format,
      maxChars: request.maxChars,
      includeLinks: request.includeLinks,
      includeImages: request.includeImages,
    })

    return {
      rawHtml,
      contentType,
      extracted: {
        ok: true,
        url: request.url,
        final_url: finalUrl,
        content_type: contentType,
        fetch_method: 'http',
        ...parsed,
      },
    }
  }

  private async fetchViaBrowser(request: DiscoveryFetchRequest): Promise<DiscoveryFetchResponse | ReturnType<typeof buildCaptchaEnvelope>> {
    const partition = 'persist:discovery-fetch-browser'
    const browserSession = session.fromPartition(partition)
    await browserSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })
    await browserSession.setUserAgent(FETCH_USER_AGENT)

    const win = new BrowserWindow({
      width: 1280,
      height: 900,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true,
        partition,
        javascript: true,
      },
    })

    try {
      await Promise.race([
        win.loadURL(request.url),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Fetch page navigation timeout')), request.timeoutMs)),
      ])

      const startedAt = Date.now()
      let bodyText = ''
      while (Date.now() - startedAt < request.timeoutMs) {
        const state = await win.webContents.executeJavaScript(`
          (() => ({
            readyState: document.readyState,
            textLength: (document.body?.innerText || '').trim().length,
            text: document.body?.innerText || ''
          }))()
        `).catch(() => ({ readyState: 'loading', textLength: 0, text: '' }))

        bodyText = state.text || ''
        if (hasCaptchaText(bodyText)) {
          return buildCaptchaEnvelope({
            engine: 'fetch',
            action: 'read',
            verifyUrl: win.webContents.getURL() || request.url,
            message: 'Human verification required before the page content can be fetched.',
          })
        }

        if (state.readyState === 'complete' && state.textLength > 120) {
          break
        }
        await new Promise(resolve => setTimeout(resolve, 500))
      }

      const finalUrl = win.webContents.getURL() || request.url
      const html = await win.webContents.executeJavaScript('document.documentElement.outerHTML').catch(() => '')
      const contentType = await win.webContents.executeJavaScript('document.contentType || "text/html"').catch(() => 'text/html')

      if (hasCaptchaText(`${finalUrl}\n${bodyText}\n${html}`)) {
        return buildCaptchaEnvelope({
          engine: 'fetch',
          action: 'read',
          verifyUrl: finalUrl,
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

      return {
        ok: true,
        url: request.url,
        final_url: finalUrl,
        content_type: contentType,
        fetch_method: 'browser',
        ...parsed,
      }
    } finally {
      if (!win.isDestroyed()) {
        win.destroy()
      }
    }
  }
}

export const discoveryFetchService = new DiscoveryFetchService()

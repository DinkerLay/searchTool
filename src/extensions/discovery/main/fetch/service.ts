import { BrowserWindow, session } from 'electron'

import { hasCaptchaText } from '../../../../main/search/browser/waiters'
import { buildCaptchaEnvelope } from '../../shared/captcha'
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

function buildHtmlExtractionScript(args: { html: string; baseUrl: string; request: DiscoveryFetchRequest }): string {
  return `
    (() => {
      const rawHtml = ${JSON.stringify(args.html)};
      const baseUrl = ${JSON.stringify(args.baseUrl)};
      const options = ${JSON.stringify(args.request)};
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtml, 'text/html');

      const removeSelectors = 'script, style, noscript, iframe, svg, canvas, form, button, nav';
      doc.querySelectorAll(removeSelectors).forEach((node) => node.remove());
      if (options.mode === 'readable') {
        doc.querySelectorAll('header, footer, aside').forEach((node) => node.remove());
      }

      const root = options.mode === 'full'
        ? (doc.body || doc.documentElement)
        : doc.querySelector('article, main, [role="main"], .article, .post, #content, .content') || doc.body || doc.documentElement;

      const absolutize = (value) => {
        if (!value) return '';
        try {
          return new URL(value, baseUrl).toString();
        } catch {
          return value;
        }
      };

      const clone = root.cloneNode(true);
      clone.querySelectorAll('a[href]').forEach((node) => node.setAttribute('href', absolutize(node.getAttribute('href'))));
      clone.querySelectorAll('img[src]').forEach((node) => node.setAttribute('src', absolutize(node.getAttribute('src'))));

      const normalizeText = (value) => (value || '').replace(/\\u00a0/g, ' ').replace(/\\s+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').replace(/[ \\t]{2,}/g, ' ').trim();

      const nodeToMarkdown = (node, listDepth = 0) => {
        if (!node) return '';
        if (node.nodeType === Node.TEXT_NODE) {
          return node.textContent || '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return '';
        }

        const tag = node.tagName.toLowerCase();
        const text = normalizeText(node.textContent || '');
        const children = Array.from(node.childNodes).map((child) => nodeToMarkdown(child, listDepth + (tag === 'ul' || tag === 'ol' ? 1 : 0))).join('');

        if (tag === 'br') return '\\n';
        if (tag === 'hr') return '\\n---\\n\\n';
        if (tag === 'img') {
          if (!options.includeImages) return '';
          const alt = normalizeText(node.getAttribute('alt') || '');
          const src = absolutize(node.getAttribute('src') || '');
          return src ? '![' + alt + '](' + src + ')\\n\\n' : '';
        }
        if (tag === 'a') {
          const href = absolutize(node.getAttribute('href') || '');
          const label = normalizeText(children || text || href);
          return href ? '[' + (label || href) + '](' + href + ')' : label;
        }
        if (tag === 'code' && node.parentElement?.tagName.toLowerCase() !== 'pre') {
          return text ? String.fromCharCode(96) + text + String.fromCharCode(96) : '';
        }
        if (tag === 'pre') {
          const code = node.innerText || text;
          return code ? '\\n' + String.fromCharCode(96).repeat(3) + '\\n' + code.trim() + '\\n' + String.fromCharCode(96).repeat(3) + '\\n\\n' : '';
        }
        if (/^h[1-6]$/.test(tag)) {
          const depth = Number(tag[1]);
          return text ? '#'.repeat(depth) + ' ' + text + '\\n\\n' : '';
        }
        if (tag === 'blockquote') {
          return text
            ? text.split('\\n').map((line) => line.trim() ? '> ' + line.trim() : '>').join('\\n') + '\\n\\n'
            : '';
        }
        if (tag === 'li') {
          const prefix = node.parentElement?.tagName.toLowerCase() === 'ol' ? '1.' : '-';
          return text ? '  '.repeat(Math.max(listDepth - 1, 0)) + prefix + ' ' + text + '\\n' : '';
        }
        if (tag === 'ul' || tag === 'ol') {
          return children + '\\n';
        }
        if (['p', 'section', 'article', 'main', 'div'].includes(tag)) {
          return text ? (children || text) + '\\n\\n' : children;
        }

        return children || text;
      };

      const text = normalizeText(clone.innerText || clone.textContent || '');
      const markdown = normalizeText(nodeToMarkdown(clone));
      const links = Array.from(clone.querySelectorAll('a[href]'))
        .map((node) => ({
          text: normalizeText(node.textContent || ''),
          url: absolutize(node.getAttribute('href') || ''),
        }))
        .filter((item) => item.url)
        .slice(0, 50);
      const getMeta = (...names) => {
        for (const name of names) {
          const value = doc.querySelector(\`meta[name="\${name}"], meta[property="\${name}"]\`)?.getAttribute('content');
          if (value) return value.trim();
        }
        return '';
      };
      const html = options.format === 'html' ? clone.innerHTML.trim() : undefined;
      const limitedText = text.slice(0, options.maxChars);
      const limitedMarkdown = markdown.slice(0, options.maxChars);
      const limitedHtml = html ? html.slice(0, Math.max(options.maxChars * 2, options.maxChars)) : undefined;

      return {
        title: normalizeText(doc.title || getMeta('og:title', 'twitter:title')),
        site_name: normalizeText(getMeta('og:site_name')) || new URL(baseUrl).hostname,
        published_at: normalizeText(getMeta('article:published_time', 'og:updated_time', 'datePublished')),
        byline: normalizeText(getMeta('author')),
        excerpt: limitedText.slice(0, 280),
        markdown: options.format === 'markdown' ? limitedMarkdown : undefined,
        text: options.format === 'text' ? limitedText : limitedText,
        html: options.format === 'html' ? limitedHtml : undefined,
        links,
      };
    })()
  `
}

function buildLiveExtractionScript(request: DiscoveryFetchRequest): string {
  return `
    (() => {
      const options = ${JSON.stringify(request)};
      const removeSelectors = 'script, style, noscript, iframe, svg, canvas, form, button, nav';
      document.querySelectorAll(removeSelectors).forEach((node) => node.remove());
      if (options.mode === 'readable') {
        document.querySelectorAll('header, footer, aside').forEach((node) => node.remove());
      }
      const root = options.mode === 'full'
        ? (document.body || document.documentElement)
        : document.querySelector('article, main, [role="main"], .article, .post, #content, .content') || document.body || document.documentElement;
      const clone = root.cloneNode(true);
      clone.querySelectorAll('a[href]').forEach((node) => node.setAttribute('href', new URL(node.getAttribute('href'), location.href).toString()));
      clone.querySelectorAll('img[src]').forEach((node) => node.setAttribute('src', new URL(node.getAttribute('src'), location.href).toString()));
      const normalizeText = (value) => (value || '').replace(/\\u00a0/g, ' ').replace(/\\s+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').replace(/[ \\t]{2,}/g, ' ').trim();
      const nodeToMarkdown = (node, listDepth = 0) => {
        if (!node) return '';
        if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
        if (node.nodeType !== Node.ELEMENT_NODE) return '';
        const tag = node.tagName.toLowerCase();
        const text = normalizeText(node.textContent || '');
        const children = Array.from(node.childNodes).map((child) => nodeToMarkdown(child, listDepth + (tag === 'ul' || tag === 'ol' ? 1 : 0))).join('');
        if (tag === 'br') return '\\n';
        if (tag === 'img') {
          if (!options.includeImages) return '';
          const alt = normalizeText(node.getAttribute('alt') || '');
          const src = node.getAttribute('src') || '';
          return src ? '![' + alt + '](' + src + ')\\n\\n' : '';
        }
        if (tag === 'a') {
          const href = node.getAttribute('href') || '';
          const label = normalizeText(children || text || href);
          return href ? '[' + (label || href) + '](' + href + ')' : label;
        }
        if (/^h[1-6]$/.test(tag)) return text ? '#'.repeat(Number(tag[1])) + ' ' + text + '\\n\\n' : '';
        if (tag === 'li') {
          const prefix = node.parentElement?.tagName.toLowerCase() === 'ol' ? '1.' : '-';
          return text ? '  '.repeat(Math.max(listDepth - 1, 0)) + prefix + ' ' + text + '\\n' : '';
        }
        if (tag === 'pre') {
          return text ? '\\n' + String.fromCharCode(96).repeat(3) + '\\n' + (node.innerText || text).trim() + '\\n' + String.fromCharCode(96).repeat(3) + '\\n\\n' : '';
        }
        if (['p', 'section', 'article', 'main', 'div'].includes(tag)) return text ? (children || text) + '\\n\\n' : children;
        return children || text;
      };
      const getMeta = (...names) => {
        for (const name of names) {
          const value = document.querySelector(\`meta[name="\${name}"], meta[property="\${name}"]\`)?.getAttribute('content');
          if (value) return value.trim();
        }
        return '';
      };
      const text = normalizeText(clone.innerText || clone.textContent || '');
      const markdown = normalizeText(nodeToMarkdown(clone));
      return {
        title: normalizeText(document.title || getMeta('og:title', 'twitter:title')),
        site_name: normalizeText(getMeta('og:site_name')) || location.hostname,
        published_at: normalizeText(getMeta('article:published_time', 'og:updated_time', 'datePublished')),
        byline: normalizeText(getMeta('author')),
        excerpt: text.slice(0, 280),
        markdown: options.format === 'markdown' ? markdown.slice(0, options.maxChars) : undefined,
        text: text.slice(0, options.maxChars),
        html: options.format === 'html' ? clone.innerHTML.trim().slice(0, Math.max(options.maxChars * 2, options.maxChars)) : undefined,
        links: Array.from(clone.querySelectorAll('a[href]')).slice(0, 50).map((node) => ({
          text: normalizeText(node.textContent || ''),
          url: node.getAttribute('href') || '',
        })).filter((item) => item.url),
      };
    })()
  `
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

    const finalUrl = response.url
    const contentType = response.headers.get('content-type') || ''
    const rawHtml = await response.text()

    if (hasCaptchaText(`${finalUrl}\n${rawHtml}`)) {
      return buildCaptchaEnvelope({
        engine: 'fetch',
        action: 'read',
        verifyUrl: finalUrl || request.url,
        message: 'Human verification required before the page content can be fetched.',
      })
    }

    const parsed = await this.extractFromHtml(rawHtml, finalUrl || request.url, request)
    return {
      rawHtml,
      contentType,
      extracted: {
        ok: true,
        url: request.url,
        final_url: finalUrl || request.url,
        content_type: contentType,
        fetch_method: 'http',
        ...parsed,
      },
    }
  }

  private async extractFromHtml(html: string, baseUrl: string, request: DiscoveryFetchRequest): Promise<Omit<DiscoveryFetchResponse, 'url' | 'final_url' | 'content_type' | 'fetch_method' | 'ok'>> {
    const parserWindow = new BrowserWindow({
      width: 1200,
      height: 900,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true,
        javascript: true,
      },
    })

    try {
      await parserWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><head><meta charset="utf-8" /></head><body></body></html>'))
      return await parserWindow.webContents.executeJavaScript(buildHtmlExtractionScript({
        html,
        baseUrl,
        request,
      }))
    } finally {
      if (!parserWindow.isDestroyed()) {
        parserWindow.destroy()
      }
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
      while (Date.now() - startedAt < request.timeoutMs) {
        const state = await win.webContents.executeJavaScript(`
          (() => ({
            readyState: document.readyState,
            textLength: (document.body?.innerText || '').trim().length,
            text: document.body?.innerText || ''
          }))()
        `).catch(() => ({ readyState: 'loading', textLength: 0, text: '' }))

        if (hasCaptchaText(state.text || '')) {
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

      const contentType = await win.webContents.executeJavaScript('document.contentType || "text/html"').catch(() => 'text/html')
      const extracted = await win.webContents.executeJavaScript(buildLiveExtractionScript(request))
      return {
        ok: true,
        url: request.url,
        final_url: win.webContents.getURL() || request.url,
        content_type: contentType,
        fetch_method: 'browser',
        ...extracted,
      }
    } finally {
      if (!win.isDestroyed()) {
        win.destroy()
      }
    }
  }
}

export const discoveryFetchService = new DiscoveryFetchService()

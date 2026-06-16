import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

import { matchSiteRule } from './sites/index.ts'
import { enrichMsnExtractedMetadata } from './sites/msn.ts'
import type { DiscoveryFetchRequest } from './request'

export interface ExtractFetchContentInput {
  html: string
  url: string
  mode: DiscoveryFetchRequest['mode']
  format: DiscoveryFetchRequest['format']
  maxChars: number
  includeLinks: boolean
  includeImages: boolean
}

export interface ExtractFetchContentResult {
  title?: string
  site_name?: string
  publisher?: string
  original_source_url?: string
  published_at?: string
  byline?: string
  excerpt?: string
  markdown?: string
  text?: string
  html?: string
  links?: Array<{ text: string; url: string }>
}

const REMOVABLE_SELECTORS = 'script, style, noscript, iframe, svg, canvas, form, button'
const READABLE_LAYOUT_SELECTORS = 'header, footer, aside, nav'

function normalizeWhitespace(value: string | undefined | null): string {
  return (value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function getMeta(document: Document, ...names: string[]): string {
  for (const name of names) {
    const value = document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content')
    if (value) return value.trim()
  }
  return ''
}

function parseDocument(html: string, url: string): Document {
  const { document } = parseHTML(html)
  Object.defineProperty(document, 'baseURI', {
    value: url,
    configurable: true,
  })
  return document
}

function absolutizeDocument(document: Document): void {
  const baseUrl = document.baseURI
  document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((node) => {
    try {
      node.href = new URL(node.getAttribute('href') || '', baseUrl).toString()
    } catch {
      // leave as-is
    }
  })
  document.querySelectorAll<HTMLImageElement>('img[src]').forEach((node) => {
    try {
      node.src = new URL(node.getAttribute('src') || '', baseUrl).toString()
    } catch {
      // leave as-is
    }
  })
}

function cleanupDocument(document: Document, mode: DiscoveryFetchRequest['mode']): void {
  document.querySelectorAll(REMOVABLE_SELECTORS).forEach((node) => node.remove())
  if (mode === 'readable') {
    document.querySelectorAll(READABLE_LAYOUT_SELECTORS).forEach((node) => node.remove())
  }
}

function getFallbackContentHtml(document: Document, mode: DiscoveryFetchRequest['mode']): string {
  if (mode === 'full') {
    return document.body?.innerHTML?.trim() || document.documentElement.innerHTML.trim()
  }
  const root = document.querySelector('article, main, [role="main"], .article, .post, #content, .content')
  return root?.innerHTML?.trim() || document.body?.innerHTML?.trim() || document.documentElement.innerHTML.trim()
}

function createTurndownService(options: Pick<ExtractFetchContentInput, 'includeLinks' | 'includeImages'>): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '_',
  })
  service.use(gfm)

  if (!options.includeLinks) {
    service.addRule('flattenLinks', {
      filter: 'a',
      replacement: (_content, node) => normalizeWhitespace(node.textContent || ''),
    })
  }

  if (!options.includeImages) {
    service.addRule('dropImages', {
      filter: 'img',
      replacement: () => '',
    })
  }

  return service
}

function collectLinks(document: Document, includeLinks: boolean): Array<{ text: string; url: string }> {
  if (!includeLinks) return []
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
    .map((node) => ({
      text: normalizeWhitespace(node.textContent || ''),
      url: node.href,
    }))
    .filter((item) => item.url)
    .slice(0, 50)
}

function clip(value: string | undefined, maxChars: number): string | undefined {
  if (!value) return undefined
  return value.slice(0, maxChars)
}

export function extractFetchContentFromHtml(input: ExtractFetchContentInput): ExtractFetchContentResult {
  const document = parseDocument(input.html, input.url)
  absolutizeDocument(document)
  const siteRule = matchSiteRule(input.url)
  const siteMetadata = siteRule?.extractMetadata?.({
    document,
    url: new URL(input.url),
  }) || {}
  cleanupDocument(document, input.mode)

  const article = input.mode === 'readable'
    ? new Readability(document.cloneNode(true) as Document).parse()
    : null

  const title = normalizeWhitespace(article?.title || document.title || getMeta(document, 'og:title', 'twitter:title'))
  const siteName = normalizeWhitespace(getMeta(document, 'og:site_name')) || new URL(input.url).hostname
  const publishedAt = normalizeWhitespace(article?.publishedTime || getMeta(document, 'article:published_time', 'og:updated_time', 'datePublished'))
  const byline = normalizeWhitespace(article?.byline || getMeta(document, 'author'))

  const contentHtml = normalizeWhitespace(article?.content) || normalizeWhitespace(getFallbackContentHtml(document, input.mode))
  const contentDocument = parseDocument(`<!doctype html><html><body>${contentHtml}</body></html>`, input.url)
  cleanupDocument(contentDocument, input.mode)
  absolutizeDocument(contentDocument)

  const html = normalizeWhitespace(contentDocument.body.innerHTML)
  const text = normalizeWhitespace(contentDocument.body.textContent || '')
  const excerpt = normalizeWhitespace(article?.excerpt || text.slice(0, 280))
  const links = collectLinks(contentDocument, input.includeLinks)
  const turndown = createTurndownService(input)
  const markdown = normalizeWhitespace(turndown.turndown(contentDocument.body.innerHTML))
  const extractedMetadata = siteRule?.id === 'msn'
    ? enrichMsnExtractedMetadata({
      url: new URL(input.url),
      title: title || undefined,
      links,
    })
    : {}

  return {
    title: title || undefined,
    site_name: siteName || undefined,
    publisher: extractedMetadata.publisher || siteMetadata.publisher,
    original_source_url: extractedMetadata.original_source_url || siteMetadata.original_source_url,
    published_at: publishedAt || undefined,
    byline: byline || undefined,
    excerpt: clip(excerpt, Math.min(input.maxChars, 280)),
    markdown: input.format === 'markdown' ? clip(markdown, input.maxChars) : undefined,
    text: input.format === 'text' ? clip(text, input.maxChars) : clip(text, input.maxChars),
    html: input.format === 'html' ? clip(html, Math.max(input.maxChars * 2, input.maxChars)) : undefined,
    links,
  }
}

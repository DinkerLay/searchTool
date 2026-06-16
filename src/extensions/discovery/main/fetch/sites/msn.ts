import type { DiscoveryFetchResponse } from '../contracts.ts'

interface ExtractedLink {
  text: string
  url: string
}

function normalizePublisher(value: string | undefined): string | undefined {
  const normalized = (value || '')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/\s+/g, ' ')
    .trim()

  return normalized || undefined
}

function isExternalHttpUrl(href: string | undefined, currentUrl: URL): boolean {
  if (!href || !/^https?:/i.test(href)) {
    return false
  }

  try {
    const hostname = new URL(href).hostname.toLowerCase()
    return hostname !== currentUrl.hostname.toLowerCase() && !hostname.endsWith('.msn.com')
  } catch {
    return false
  }
}

function publisherFromHostname(hostname: string | undefined): string | undefined {
  const normalized = (hostname || '').toLowerCase().replace(/^www\./, '')
  if (!normalized) return undefined

  const knownPublishers: Record<string, string> = {
    'foxnews.com': 'Fox News',
    'cnn.com': 'CNN',
    'nytimes.com': 'The New York Times',
    'wsj.com': 'The Wall Street Journal',
    'nypost.com': 'New York Post',
  }

  const directMatch = knownPublishers[normalized]
  if (directMatch) return directMatch

  const label = normalized.split('.').find(Boolean)
  if (!label) return undefined
  return label
    .split(/[-_]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function extractOriginalSourceUrl(document: Document, currentUrl: URL): string | undefined {
  const canonicalHref = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''
  if (isExternalHttpUrl(canonicalHref, currentUrl)) {
    return canonicalHref
  }

  const candidate = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
    .find((link) => {
      const href = link.href || link.getAttribute('href') || ''
      if (!isExternalHttpUrl(href, currentUrl)) {
        return false
      }

      return /original|source|full story|read the full/i.test(link.textContent || '')
    })

  return candidate?.href
}

function extractPublisher(document: Document): string | undefined {
  const textCandidates = Array.from(document.querySelectorAll('p, span, div, a'))
    .map((node) => node.textContent || '')
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  for (const value of textCandidates) {
    const fromMatch = value.match(/^(?:from|source:|originally published by)\s+([A-Z][A-Za-z0-9&.' -]{1,80})$/i)
    if (fromMatch?.[1]) {
      return normalizePublisher(fromMatch[1])
    }
  }

  const anchorMatch = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
    .map((link) => link.textContent || '')
    .find((value) => /\bfrom\s+[A-Z]/.test(value))

  const publisherMatch = anchorMatch?.match(/\bfrom\s+([A-Z][A-Za-z0-9&.' -]{1,80})/i)
  return normalizePublisher(publisherMatch?.[1])
}

function normalizeComparableText(value: string | undefined): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferOriginalSourceFromLinks(args: {
  currentUrl: URL
  title?: string
  links?: ExtractedLink[]
}): string | undefined {
  const links = (args.links || []).filter((link) => isExternalHttpUrl(link.url, args.currentUrl))
  if (!links.length) return undefined

  const normalizedTitle = normalizeComparableText(args.title)
  if (normalizedTitle) {
    const exactTitleMatch = links.find((link) => normalizeComparableText(link.text) === normalizedTitle)
    if (exactTitleMatch) {
      return exactTitleMatch.url
    }
  }

  const labeledSourceMatch = links.find((link) =>
    /original article source|read on the .* app|full story|source/i.test(link.text || ''),
  )
  if (labeledSourceMatch) {
    return labeledSourceMatch.url
  }

  return links[links.length - 1]?.url
}

export function enrichMsnExtractedMetadata(args: {
  url: URL
  title?: string
  links?: ExtractedLink[]
}): Partial<DiscoveryFetchResponse> {
  const originalSourceUrl = inferOriginalSourceFromLinks({
    currentUrl: args.url,
    title: args.title,
    links: args.links,
  })

  return {
    original_source_url: originalSourceUrl,
    publisher: publisherFromHostname(
      originalSourceUrl
        ? new URL(originalSourceUrl).hostname
        : undefined,
    ),
  }
}

export const msnSiteRule = {
  id: 'msn',
  interactionHints: ['continue-reading'],
  matches(url: URL): boolean {
    return /(^|\.)msn\.com$/i.test(url.hostname)
  },
  extractMetadata(args: {
    document: Document
    url: URL
  }): Partial<DiscoveryFetchResponse> {
    const originalSourceUrl = extractOriginalSourceUrl(args.document, args.url)
    const publisher = extractPublisher(args.document)
      || publisherFromHostname(
        originalSourceUrl
          ? new URL(originalSourceUrl).hostname
          : undefined,
      )

    return {
      publisher,
      original_source_url: originalSourceUrl,
    }
  },
}

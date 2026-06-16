import type { DiscoveryFetchResponse } from '../contracts.ts'

function normalizePublisher(value: string | undefined): string | undefined {
  const normalized = (value || '')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/\s+/g, ' ')
    .trim()

  return normalized || undefined
}

function extractOriginalSourceUrl(document: Document, currentUrl: URL): string | undefined {
  const candidate = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
    .find((link) => {
      const href = link.href || link.getAttribute('href') || ''
      if (!/^https?:/i.test(href)) {
        return false
      }

      const hostname = new URL(href).hostname.toLowerCase()
      if (hostname === currentUrl.hostname.toLowerCase() || hostname.endsWith('.msn.com')) {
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

    return {
      publisher,
      original_source_url: originalSourceUrl,
    }
  },
}

import { createHash } from 'crypto'
import { SearchEngineId, SearchResult, SearchResultType } from './types'

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'msclkid',
  'yclid',
  'spm',
])

export function normalizeUrlForClustering(input: string): string {
  try {
    const url = new URL(input)
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key)
      }
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '')
    const query = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b))
    url.search = ''
    for (const [key, value] of query) {
      url.searchParams.append(key, value)
    }
    if (url.pathname !== '/') {
      url.pathname = url.pathname.replace(/\/+$/, '')
    }
    return url.toString()
  } catch {
    return ''
  }
}

export function getDomain(input: string): string {
  try {
    return new URL(input).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

export function displayUrl(input: string): string {
  try {
    const url = new URL(input)
    return `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`
  } catch {
    return input
  }
}

export function buildResultId(engine: SearchEngineId, url: string): string {
  const hash = createHash('md5').update(`${engine}:${normalizeUrlForClustering(url) || url}`).digest('hex')
  return `s_${hash.slice(0, 16)}`
}

export function normalizeResult(input: {
  engine: SearchEngineId
  rank: number
  type?: SearchResultType
  title?: string
  url?: string
  snippet?: string
  published_at?: string
  source?: string
}): SearchResult | null {
  const title = (input.title || '').trim()
  const url = (input.url || '').trim()
  if (!title || !/^https?:\/\//i.test(url)) {
    return null
  }
  const domain = getDomain(url)
  return {
    id: buildResultId(input.engine, url),
    rank: input.rank,
    type: input.type || 'organic',
    title,
    url,
    display_url: displayUrl(url),
    snippet: (input.snippet || '').trim(),
    domain,
    position: { absolute: input.rank },
    engine: input.engine,
    published_at: input.published_at,
    source: input.source,
  }
}

export function dedupeResults(results: SearchResult[]): SearchResult[] {
  const seen = new Set<string>()
  const deduped: SearchResult[] = []
  for (const result of results) {
    const key = normalizeUrlForClustering(result.url) || result.url
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(result)
  }
  return deduped
}


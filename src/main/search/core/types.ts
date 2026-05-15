export type SearchAction = 'search' | 'news' | 'image'
export type SearchMode = 'fast' | 'any' | 'balanced'
export type SearchEngineId = 'bing' | 'baidu' | 'duckduckgo' | 'google' | 'yandex' | 'ecosia'

export const SEARCH_ENGINES: SearchEngineId[] = ['bing', 'baidu', 'duckduckgo', 'google', 'yandex', 'ecosia']

export interface SearchQuery {
  text: string
  lang?: string
  region?: string
  timeoutMs?: number
  cacheTtlMs?: number
  proxyMode?: 'system' | 'none'
  date?: string
  file?: string
  site?: string
  limit: number
  start: number
  format: 'json'
  engines?: SearchEngineId[]
  mode?: SearchMode
  dedupe?: boolean
  merge?: boolean
}

export type SearchResultType =
  | 'organic'
  | 'ad'
  | 'featured_snippet'
  | 'knowledge_panel'
  | 'people_also_ask'
  | 'video'
  | 'image'
  | 'news'
  | 'shopping'
  | 'local'
  | 'answer_box'

export interface SearchResult {
  id: string
  rank: number
  type: SearchResultType
  title: string
  url: string
  display_url: string
  snippet: string
  domain: string
  favicon?: string
  position?: { absolute: number }
  engine: SearchEngineId
  published_at?: string
  source?: string
}

export interface SearchClusterOccurrence {
  engine: SearchEngineId
  rank: number
  result_id: string
}

export interface SearchCluster {
  id: string
  canonical_url: string
  domain: string
  title: string
  occurrences: SearchClusterOccurrence[]
  engines_count: number
  best_rank: number
  score: number
}

export interface EngineErrorDetail {
  engine: SearchEngineId
  error: string
  message?: string
}

export interface SearchEnvelope {
  query: {
    text: string
    lang?: string
    engines_requested: SearchEngineId[]
  }
  meta: {
    request_id: string
    requested_at: string
    took_ms: number
    engines_responded?: SearchEngineId[]
    engines_failed: SearchEngineId[]
    engine_errors?: EngineErrorDetail[]
    version: 'chat2api-search-1'
  }
  results: SearchResult[]
  pagination: {
    page: number
    has_more: boolean
    next_start: number
  }
  clusters?: SearchCluster[]
}

export interface BrowserRunResult {
  ok: boolean
  url: string
  finalUrl: string
  html?: string
  screenshotPath?: string
  results?: unknown[]
  error?: {
    code: 'timeout' | 'captcha' | 'no_results' | 'navigation_error' | 'extract_error' | 'unsupported'
    message: string
  }
  tookMs: number
}

export interface SearchEngineStatus {
  engine: SearchEngineId
  ok: boolean
  tookMs: number
  error?: string
  message?: string
}

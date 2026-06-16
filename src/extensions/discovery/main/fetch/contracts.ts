export type FetchMethod = 'http' | 'browser'

export interface FetchQuality {
  score: number
  signals: string[]
}

export interface DiscoveryFetchResponse {
  ok?: boolean
  url: string
  final_url: string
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
  content_type?: string
  fetch_method: FetchMethod
  actions_taken?: string[]
  quality?: FetchQuality
}

function clampUnitScore(value: unknown): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.min(Math.max(numeric, 0), 1)
}

function uniqueStrings(values: readonly string[] | undefined): string[] {
  const seen = new Set<string>()
  const normalized: string[] = []

  for (const value of values || []) {
    if (!value || seen.has(value)) continue
    seen.add(value)
    normalized.push(value)
  }

  return normalized
}

export function normalizeFetchQuality(input?: Partial<FetchQuality>): FetchQuality {
  return {
    score: clampUnitScore(input?.score),
    signals: uniqueStrings(input?.signals),
  }
}

export function normalizeActionsTaken(actions: readonly string[] = []): string[] {
  return uniqueStrings(actions)
}

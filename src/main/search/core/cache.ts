import { SearchAction, SearchEngineId, SearchEnvelope, SearchQuery } from './types'

type CacheEntry = {
  expiresAt: number
  envelope: SearchEnvelope
}

export class SearchResponseCache {
  private entries = new Map<string, CacheEntry>()

  constructor(private readonly ttlMs: number = 5 * 60 * 1000, private readonly maxEntries: number = 500) {}

  get(key: string): SearchEnvelope | null {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      this.entries.delete(key)
      return null
    }
    return entry.envelope
  }

  set(key: string, envelope: SearchEnvelope, ttlMs?: number): void {
    if (this.entries.size >= this.maxEntries) {
      const firstKey = this.entries.keys().next().value
      if (firstKey) this.entries.delete(firstKey)
    }
    this.entries.set(key, { expiresAt: Date.now() + (ttlMs || this.ttlMs), envelope })
  }

  stats(): { size: number; maxEntries: number; ttlMs: number } {
    return { size: this.entries.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs }
  }
}

export function buildCacheKey(engine: SearchEngineId | 'mega', action: SearchAction, query: SearchQuery): string {
  return JSON.stringify({
    engine,
    action,
    text: query.text,
    lang: query.lang,
    date: query.date,
    file: query.file,
    site: query.site,
    limit: query.limit,
    start: query.start,
    region: query.region,
    timeoutMs: query.timeoutMs,
    cacheTtlMs: query.cacheTtlMs,
    proxyMode: query.proxyMode,
    engines: query.engines?.slice().sort(),
    mode: query.mode,
    dedupe: query.dedupe,
    merge: query.merge,
  })
}

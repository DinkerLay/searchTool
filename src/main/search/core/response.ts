import { randomUUID } from 'crypto'
import { SearchCluster, SearchEngineId, SearchEnvelope, SearchQuery, SearchResult } from './types'

export function createRequestId(): string {
  return `search-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`
}

export function buildEnvelope(args: {
  query: SearchQuery
  requestId: string
  startedAt: number
  engines: SearchEngineId[]
  results: SearchResult[]
  enginesResponded?: SearchEngineId[]
  engineErrors?: SearchEnvelope['meta']['engine_errors']
  clusters?: SearchCluster[]
}): SearchEnvelope {
  const limit = args.query.limit > 0 ? args.query.limit : 10
  const start = args.query.start >= 0 ? args.query.start : 0
  const enginesFailed = (args.engineErrors || []).map(error => error.engine)
  const envelope: SearchEnvelope = {
    query: {
      text: args.query.text,
      lang: args.query.lang,
      engines_requested: args.engines,
    },
    meta: {
      request_id: args.requestId,
      requested_at: new Date(args.startedAt).toISOString(),
      took_ms: Date.now() - args.startedAt,
      engines_responded: args.enginesResponded,
      engines_failed: enginesFailed,
      engine_errors: args.engineErrors?.length ? args.engineErrors : undefined,
      version: 'chat2api-search-1',
    },
    results: args.results,
    pagination: {
      page: Math.floor(start / limit) + 1,
      has_more: args.results.filter(result => result.type !== 'ad').length >= limit,
      next_start: start + limit,
    },
  }
  if (args.clusters) {
    envelope.clusters = args.clusters
  }
  return envelope
}


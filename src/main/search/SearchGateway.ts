import { buildCacheKey, SearchResponseCache } from './core/cache'
import { SearchCircuitBreaker } from './core/resilience'
import { buildEnvelope, createRequestId } from './core/response'
import { SearchError, SearchErrorReason } from './core/errors'
import { SEARCH_ENGINES, SearchAction, SearchEngineId, SearchEnvelope, SearchQuery } from './core/types'
import { searchEngineRegistry } from './engines/registry'
import { runEngine, runMegaSearch } from './mega/MegaSearch'

type SearchRequestStats = {
  total: number
  success: number
  failure: number
  total_latency_ms: number
  per_engine: Record<SearchEngineId | 'mega', number>
  per_action: Record<SearchAction, number>
}

export class SearchGateway {
  private cache = new SearchResponseCache()
  private circuitBreaker = new SearchCircuitBreaker()
  private requestStats: SearchRequestStats = {
    total: 0,
    success: 0,
    failure: 0,
    total_latency_ms: 0,
    per_engine: {} as Record<SearchEngineId | 'mega', number>,
    per_action: {} as Record<SearchAction, number>,
  }

  async search(engineId: SearchEngineId, action: SearchAction, query: SearchQuery): Promise<SearchEnvelope> {
    const startedAt = Date.now()
    try {
      const requestId = createRequestId()
      const engine = searchEngineRegistry.get(engineId)
      if (!engine) {
        throw new SearchError(SearchErrorReason.UnknownEngine, `Unknown search engine: ${engineId}`, 404)
      }
      if (!this.circuitBreaker.canRun(engineId)) {
        throw new SearchError(SearchErrorReason.EngineUnavailable, `Search engine circuit is open: ${engineId}`, 503)
      }

      const cacheKey = buildCacheKey(engineId, action, query)
      const cached = this.cache.get(cacheKey)
      if (cached) {
        this.recordRequestStats(true, Date.now() - startedAt, [engineId], action)
        return cached
      }

      const run = await runEngine(engine, action, query, requestId)
      if (!run.ok) {
        const detail = run.error
        if (this.shouldRecordFailure(detail?.error)) {
          this.circuitBreaker.recordFailure(engineId)
        }
        throw new SearchError(
          detail?.error.toUpperCase() || SearchErrorReason.EngineUnavailable,
          detail?.message || `Search engine failed: ${engineId}`,
          503
        )
      }
      this.circuitBreaker.recordSuccess(engineId)

      const envelope = buildEnvelope({
        query,
        requestId,
        startedAt,
        engines: [engineId],
        results: run.results,
        enginesResponded: [engineId],
      })
      this.cache.set(cacheKey, envelope, query.cacheTtlMs)
      this.recordRequestStats(true, Date.now() - startedAt, [engineId], action)
      return envelope
    } catch (error) {
      this.recordRequestStats(false, Date.now() - startedAt, [engineId], action)
      throw error
    }
  }

  async megaSearch(action: SearchAction, query: SearchQuery): Promise<SearchEnvelope> {
    const startedAt = Date.now()
    const engineIds = query.engines?.length ? query.engines : SEARCH_ENGINES
    try {
      const requestId = createRequestId()
      const engines = engineIds
        .map(id => searchEngineRegistry.get(id))
        .filter((engine): engine is NonNullable<typeof engine> => Boolean(engine))
        .filter(engine => this.circuitBreaker.canRun(engine.id))

      if (engines.length === 0) {
        throw new SearchError(SearchErrorReason.NoEngines, 'No available search engines', 503)
      }

      const cacheKey = buildCacheKey('mega', action, query)
      const cached = this.cache.get(cacheKey)
      if (cached) {
        this.recordRequestStats(true, Date.now() - startedAt, ['mega'], action)
        return cached
      }

      const result = await runMegaSearch({
        engines,
        action,
        query,
        requestId,
        timeoutMs: Number(process.env.SEARCH_MEGA_TIMEOUT_MS || 90000),
      })

      for (const engine of result.responded) {
        this.circuitBreaker.recordSuccess(engine)
      }
      for (const error of result.errors) {
        if (this.shouldRecordFailure(error.error)) {
          this.circuitBreaker.recordFailure(error.engine)
        }
      }

      if (result.results.length === 0 && result.errors.length > 0) {
        const first = result.errors[0]
        throw new SearchError(first.error.toUpperCase(), first.message || 'All search engines failed', 503)
      }

      const envelope = buildEnvelope({
        query,
        requestId,
        startedAt,
        engines: engineIds,
        results: result.results,
        enginesResponded: result.responded,
        engineErrors: result.errors,
        clusters: result.clusters,
      })
      this.cache.set(cacheKey, envelope, query.cacheTtlMs)
      this.recordRequestStats(true, Date.now() - startedAt, ['mega'], action)
      return envelope
    } catch (error) {
      this.recordRequestStats(false, Date.now() - startedAt, ['mega'], action)
      throw error
    }
  }

  listEngines(): Array<{ id: SearchEngineId; name: string; supported_actions: SearchAction[]; initialized: boolean }> {
    return searchEngineRegistry.list().map(engine => ({
      id: engine.id,
      name: engine.name,
      supported_actions: engine.supportedActions,
      initialized: engine.isInitialized(),
    }))
  }

  stats(): {
    requests: SearchRequestStats & { average_latency_ms: number }
    cache: ReturnType<SearchResponseCache['stats']>
    circuit_breakers: ReturnType<SearchCircuitBreaker['stats']>
  } {
    return {
      requests: {
        ...this.requestStats,
        per_engine: { ...this.requestStats.per_engine },
        per_action: { ...this.requestStats.per_action },
        average_latency_ms: this.requestStats.success
          ? Math.round(this.requestStats.total_latency_ms / this.requestStats.success)
          : 0,
      },
      cache: this.cache.stats(),
      circuit_breakers: this.circuitBreaker.stats(),
    }
  }

  private recordRequestStats(success: boolean, latencyMs: number, engines: Array<SearchEngineId | 'mega'>, action: SearchAction): void {
    this.requestStats = {
      total: this.requestStats.total + 1,
      success: success ? this.requestStats.success + 1 : this.requestStats.success,
      failure: success ? this.requestStats.failure : this.requestStats.failure + 1,
      total_latency_ms: success ? this.requestStats.total_latency_ms + latencyMs : this.requestStats.total_latency_ms,
      per_engine: { ...this.requestStats.per_engine },
      per_action: { ...this.requestStats.per_action },
    }
    for (const engine of engines) {
      this.requestStats.per_engine[engine] = (this.requestStats.per_engine[engine] || 0) + 1
    }
    this.requestStats.per_action[action] = (this.requestStats.per_action[action] || 0) + 1
  }

  private shouldRecordFailure(reason?: string): boolean {
    return String(reason || '').toLowerCase() !== 'captcha'
  }
}

export const searchGateway = new SearchGateway()

import Router from '@koa/router'
import type { Context } from 'koa'
import { storeManager } from '../../store/store'
import type { Provider } from '../../store/types'
import { searchGateway } from '../../search/SearchGateway'
import { SearchError, SearchErrorReason } from '../../search/core/errors'
import { SEARCH_ENGINES, SearchAction, SearchEngineId, SearchMode, SearchQuery } from '../../search/core/types'
import { browserViewManager } from '../../search/browser/BrowserViewManager'

const router = new Router({ prefix: '/v1/search' })

const ACTIONS: SearchAction[] = ['search', 'news', 'image']
const MODES: SearchMode[] = ['fast', 'any', 'balanced']

function getClientIP(ctx: Context): string {
  return ctx.headers['x-real-ip'] as string ||
    ctx.headers['x-forwarded-for'] as string ||
    ctx.ip ||
    'unknown'
}

function parseBool(value: unknown, defaultValue: boolean): boolean {
  if (value === undefined || value === null || value === '') return defaultValue
  return value === true || value === 'true' || value === '1'
}

function parseEngines(value: unknown): SearchEngineId[] | undefined {
  if (!value) return undefined
  const raw = Array.isArray(value) ? value.join(',') : String(value)
  const engines = raw
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean)
  const valid = engines.filter((engine): engine is SearchEngineId => SEARCH_ENGINES.includes(engine as SearchEngineId))
  return valid.length ? valid : undefined
}

function isSearchProvider(provider: Provider): boolean {
  return provider.enabled && Boolean(provider.capabilities?.includes('search') && provider.searchConfig?.engine)
}

function getSearchProviders(): Provider[] {
  return storeManager.getProviders().filter(isSearchProvider)
}

function getSearchProvider(engine: SearchEngineId, action: SearchAction): Provider | undefined {
  return getSearchProviders().find(provider => {
    const config = provider.searchConfig
    return config?.engine === engine && (!config.supportedActions || config.supportedActions.includes(action))
  })
}

function getConfiguredEngines(action: SearchAction, requested?: SearchEngineId[]): SearchEngineId[] {
  const configured = getSearchProviders()
    .filter(provider => {
      const config = provider.searchConfig
      return config?.engine && (!config.supportedActions || config.supportedActions.includes(action))
    })
    .map(provider => provider.searchConfig!.engine!)

  const uniqueConfigured = Array.from(new Set(configured))
  if (!requested?.length) return uniqueConfigured
  return requested.filter(engine => uniqueConfigured.includes(engine))
}

function applySearchProviderDefaults(query: SearchQuery, engines: SearchEngineId[], action: SearchAction): SearchQuery {
  const primaryProvider = engines
    .map(engine => getSearchProvider(engine, action))
    .find((provider): provider is Provider => Boolean(provider))
  const config = primaryProvider?.searchConfig
  if (!config) return { ...query, engines }
  return {
    ...query,
    engines,
    lang: query.lang || config.defaultLang,
    region: query.region || config.defaultRegion,
    timeoutMs: query.timeoutMs || config.timeoutMs,
    cacheTtlMs: query.cacheTtlMs || config.cacheTtlMs,
    proxyMode: query.proxyMode || config.proxyMode,
  }
}

function parseQuery(ctx: Context, body: Record<string, any> = {}): SearchQuery {
  const source = { ...ctx.query, ...body }
  const text = String(source.text || source.q || '').trim()
  if (!text) {
    throw new SearchError(SearchErrorReason.EmptyQuery, 'query cannot be empty: provide text parameter', 400)
  }
  const limit = Math.min(Math.max(Number(source.limit || 10), 1), 100)
  const start = Math.max(Number(source.start || 0), 0)
  const mode = MODES.includes(source.mode) ? source.mode as SearchMode : 'balanced'
  return {
    text,
    lang: source.lang ? String(source.lang) : undefined,
    region: source.region ? String(source.region) : undefined,
    timeoutMs: source.timeoutMs ? Math.max(Number(source.timeoutMs), 1000) : undefined,
    cacheTtlMs: source.cacheTtlMs ? Math.max(Number(source.cacheTtlMs), 0) : undefined,
    proxyMode: source.proxyMode === 'none' ? 'none' : source.proxyMode === 'system' ? 'system' : undefined,
    date: source.date ? String(source.date) : undefined,
    file: source.file ? String(source.file) : undefined,
    site: source.site ? String(source.site) : undefined,
    limit,
    start,
    format: 'json',
    engines: parseEngines(source.engines),
    mode,
    dedupe: parseBool(source.dedupe, true),
    merge: parseBool(source.merge, true),
  }
}

function writeSearchError(ctx: Context, error: unknown): void {
  const searchError = error instanceof SearchError
    ? error
    : new SearchError(SearchErrorReason.EngineUnavailable, error instanceof Error ? error.message : String(error), 500)
  ctx.status = searchError.status
  ctx.body = {
    error: searchError.status === 400 ? 'bad_request' : searchError.status === 404 ? 'not_found' : 'service_unavailable',
    code: searchError.status,
    message: searchError.message,
    reason: searchError.reason,
  }
}

function recordSearchLog(ctx: Context, args: {
  startedAt: number
  status: 'success' | 'error'
  statusCode: number
  requestBody?: string
  responseBody?: string
  errorMessage?: string
  query?: SearchQuery
}): void {
  const latency = Date.now() - args.startedAt
  storeManager.addRequestLog({
    timestamp: args.startedAt,
    status: args.status,
    statusCode: args.statusCode,
    method: ctx.method,
    url: ctx.path,
    model: args.query?.text || 'search',
    actualModel: args.query?.engines?.join(',') || 'search',
    requestBody: args.requestBody,
    userInput: args.query?.text,
    responseStatus: args.statusCode,
    responseBody: args.responseBody,
    latency,
    isStream: false,
    errorMessage: args.errorMessage,
  })
  storeManager.recordRequestInStats(args.status === 'success', latency, 'search', 'search', 'search')
  if (args.status === 'error') {
    storeManager.addLog('error', `Search request failed: ${args.errorMessage}`, {
      data: { path: ctx.path, clientIP: getClientIP(ctx), latency },
    })
  }
}

router.get('/mega/engines', async (ctx) => {
  const providers = getSearchProviders()
  ctx.body = {
    engines: searchGateway.listEngines().map(engine => {
      const provider = providers.find(item => item.searchConfig?.engine === engine.id)
      return {
        ...engine,
        provider_id: provider?.id,
        enabled: Boolean(provider),
        config: provider?.searchConfig,
      }
    }),
  }
})

router.get('/stats', async (ctx) => {
  ctx.body = searchGateway.stats()
})

router.get('/stats/cache', async (ctx) => {
  ctx.body = searchGateway.stats().cache
})

router.get('/stats/circuit-breakers', async (ctx) => {
  ctx.body = searchGateway.stats().circuit_breakers
})

router.get('/browser-view/status', async (ctx) => {
  ctx.body = browserViewManager.getSnapshot()
})

router.get('/logs/recent', async (ctx) => {
  const limit = Math.min(Math.max(Number(ctx.query.limit || 20), 1), 100)
  const allSearchLogs = storeManager.getRequestLogs().filter(log => log.url?.startsWith('/v1/search'))
  const logs = allSearchLogs
    .slice(0, limit)
    .map(log => ({
      id: log.id,
      timestamp: log.timestamp,
      status: log.status,
      statusCode: log.statusCode,
      method: log.method,
      url: log.url,
      userInput: log.userInput,
      model: log.model,
      actualModel: log.actualModel,
      latency: log.latency,
      responseStatus: log.responseStatus,
      errorMessage: log.errorMessage,
  }))
  ctx.body = {
    total: allSearchLogs.length,
    logs,
  }
})

router.get('/mega/:action', async (ctx) => {
  const startedAt = Date.now()
  let query: SearchQuery | undefined
  try {
    const action = String(ctx.params.action) as SearchAction
    if (!ACTIONS.includes(action)) {
      throw new SearchError(SearchErrorReason.UnsupportedAction, `Unsupported search action: ${action}`, 400)
    }
    const parsed = parseQuery(ctx)
    const engines = getConfiguredEngines(action, parsed.engines)
    if (engines.length === 0) {
      throw new SearchError(SearchErrorReason.NoEngines, 'No enabled search providers for this request', 503)
    }
    query = applySearchProviderDefaults(parsed, engines, action)
    const envelope = await searchGateway.megaSearch(action, query)
    ctx.body = envelope
    recordSearchLog(ctx, {
      startedAt,
      status: 'success',
      statusCode: 200,
      responseBody: JSON.stringify(envelope),
      query,
    })
  } catch (error) {
    writeSearchError(ctx, error)
    recordSearchLog(ctx, {
      startedAt,
      status: 'error',
      statusCode: ctx.status,
      responseBody: JSON.stringify(ctx.body),
      errorMessage: error instanceof Error ? error.message : String(error),
      query,
    })
  }
})

router.get('/:engine/:action', async (ctx) => {
  const startedAt = Date.now()
  let query: SearchQuery | undefined
  try {
    const engine = String(ctx.params.engine).toLowerCase() as SearchEngineId
    const action = String(ctx.params.action) as SearchAction
    if (!SEARCH_ENGINES.includes(engine)) {
      throw new SearchError(SearchErrorReason.UnknownEngine, `Unknown search engine: ${engine}`, 404)
    }
    if (!ACTIONS.includes(action)) {
      throw new SearchError(SearchErrorReason.UnsupportedAction, `Unsupported search action: ${action}`, 400)
    }
    const provider = getSearchProvider(engine, action)
    if (!provider) {
      throw new SearchError(SearchErrorReason.EngineUnavailable, `Search provider is disabled or does not support ${action}: ${engine}`, 503)
    }
    query = applySearchProviderDefaults(parseQuery(ctx), [engine], action)
    const envelope = await searchGateway.search(engine, action, query)
    ctx.body = envelope
    recordSearchLog(ctx, {
      startedAt,
      status: 'success',
      statusCode: 200,
      responseBody: JSON.stringify(envelope),
      query,
    })
  } catch (error) {
    writeSearchError(ctx, error)
    recordSearchLog(ctx, {
      startedAt,
      status: 'error',
      statusCode: ctx.status,
      responseBody: JSON.stringify(ctx.body),
      errorMessage: error instanceof Error ? error.message : String(error),
      query,
    })
  }
})

router.post('/', async (ctx) => {
  const startedAt = Date.now()
  const body = (ctx.request.body || {}) as Record<string, any>
  let query: SearchQuery | undefined
  try {
    const action = (body.action || 'search') as SearchAction
    if (!ACTIONS.includes(action)) {
      throw new SearchError(SearchErrorReason.UnsupportedAction, `Unsupported search action: ${action}`, 400)
    }
    const parsed = parseQuery(ctx, body)
    const engine = body.engine ? String(body.engine).toLowerCase() as SearchEngineId : undefined
    if (engine && !SEARCH_ENGINES.includes(engine)) {
      throw new SearchError(SearchErrorReason.UnknownEngine, `Unknown search engine: ${engine}`, 404)
    }
    const engines = engine ? [engine] : getConfiguredEngines(action, parsed.engines)
    if (engines.length === 0) {
      throw new SearchError(SearchErrorReason.NoEngines, 'No enabled search providers for this request', 503)
    }
    if (engine && !getSearchProvider(engine, action)) {
      throw new SearchError(SearchErrorReason.EngineUnavailable, `Search provider is disabled or does not support ${action}: ${engine}`, 503)
    }
    query = applySearchProviderDefaults(parsed, engines, action)
    const envelope = engine
      ? await searchGateway.search(engine, action, query)
      : await searchGateway.megaSearch(action, query)
    ctx.body = envelope
    recordSearchLog(ctx, {
      startedAt,
      status: 'success',
      statusCode: 200,
      requestBody: JSON.stringify(body),
      responseBody: JSON.stringify(envelope),
      query,
    })
  } catch (error) {
    writeSearchError(ctx, error)
    recordSearchLog(ctx, {
      startedAt,
      status: 'error',
      statusCode: ctx.status,
      requestBody: JSON.stringify(body),
      responseBody: JSON.stringify(ctx.body),
      errorMessage: error instanceof Error ? error.message : String(error),
      query,
    })
  }
})

export default router

import Router from '@koa/router'
import type { Context } from 'koa'
import { storeManager } from '../../store/store'
import type { Provider } from '../../store/types'
import { searchGateway } from '../../search/SearchGateway'
import { SearchError, SearchErrorReason } from '../../search/core/errors'
import { SEARCH_ENGINES, SearchAction, SearchEngineId, SearchMode, SearchQuery } from '../../search/core/types'
import { browserViewManager } from '../../search/browser/BrowserViewManager'
import { loadBalancer } from '../loadbalancer'
import { requestForwarder } from '../forwarder'
import { ChatCompletionRequest, ProxyContext } from '../types'
import { proxyStatusManager } from '../status'
import { buildCaptchaEnvelope } from '../../../extensions/discovery/shared/captcha.ts'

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
  if (searchError.reason === SearchErrorReason.Captcha) {
    const browserView = browserViewManager.getSnapshot('search')
    ctx.status = searchError.status
    ctx.body = buildCaptchaEnvelope({
      engine: String(ctx.params.engine || browserView.engine || ''),
      action: String(ctx.params.action || browserView.action || ''),
      verifyUrl: browserView.url,
      verifyPartition: browserView.partition,
      verifyProxyMode: browserView.proxyMode,
      message: searchError.message,
    })
    return
  }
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

function extractAssistantText(body: any): string {
  return body?.choices?.[0]?.message?.content ||
    body?.choices?.[0]?.text ||
    body?.output_text ||
    ''
}

const DEFAULT_AI_SEARCH_SYSTEM_PROMPT = `Search task:
Find reliable information for the query below.

Requirements:
- Use your native web search capability.
- Prefer primary or high-authority sources.
- For news/current events, prioritize results published or updated within the requested time window.
- Do not answer from memory when search results are available.
- Include source URLs for every factual claim that depends on web results.
- If the requested time window cannot be verified from sources, say so explicitly.

Return format:
1. Summary
   A concise answer based only on searched sources.

2. Sources
   For each source, include:
   - title
   - publisher/domain
   - published or updated time if available
   - URL
   - key evidence from the source

3. Notes
   Mention conflicts, uncertainty, missing timestamps, paywalls, or inaccessible pages.`

async function callAiProvider(args: {
  ctx: Context
  model: string
  providerId?: string
  accountId?: string
  query: string
  requestBody: Record<string, any>
}): Promise<{
  answer: string
  provider: { id: string; name: string }
  account: { id: string; name: string }
  model: string
  raw: unknown
}> {
  const startedAt = Date.now()
  const config = storeManager.getConfig()
  const selection = loadBalancer.selectAccount(
    args.model,
    config.loadBalanceStrategy,
    args.providerId,
    args.accountId
  )

  if (!selection) {
    throw new SearchError(SearchErrorReason.EngineUnavailable, `No available AI account for model: ${args.model}`, 503)
  }

  const { account, provider, actualModel } = selection
  const requestId = `aisearch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const chatRequest: ChatCompletionRequest = {
    model: args.model,
    stream: false,
    web_search: true,
    web_search_options: args.requestBody.web_search_options,
    temperature: typeof args.requestBody.temperature === 'number' ? args.requestBody.temperature : 0.2,
    messages: [
      {
        role: 'system',
        content: args.requestBody.systemPrompt || DEFAULT_AI_SEARCH_SYSTEM_PROMPT,
      },
      {
        role: 'user',
        content: args.query,
      },
    ],
  }

  const context: ProxyContext = {
    requestId,
    providerId: provider.id,
    accountId: account.id,
    model: args.model,
    actualModel,
    startTime: startedAt,
    isStream: false,
    clientIP: getClientIP(args.ctx),
  }

  proxyStatusManager.recordRequestStart(args.model, provider.id, account.id)
  const result = await requestForwarder.forwardChatCompletion(chatRequest, account, provider, actualModel, context)
  const latency = Date.now() - startedAt

  if (!result.success) {
    proxyStatusManager.recordRequestFailure(latency)
    if (result.status && result.status >= 400 && result.status !== 429) {
      loadBalancer.markAccountFailed(account.id)
    }
    storeManager.recordRequestInStats(false, latency, args.model, provider.id, account.id)
    storeManager.addRequestLog({
      timestamp: startedAt,
      status: 'error',
      statusCode: result.status || 500,
      method: 'POST',
      url: '/v1/search/ai',
      model: args.model,
      actualModel,
      providerId: provider.id,
      providerName: provider.name,
      accountId: account.id,
      accountName: account.name,
      requestBody: JSON.stringify(args.requestBody),
      userInput: args.query,
      responseStatus: result.status || 500,
      responseBody: JSON.stringify({ error: result.error }),
      latency,
      isStream: false,
      errorMessage: result.error,
    })
    throw new SearchError(SearchErrorReason.EngineUnavailable, result.error || 'AI provider request failed', result.status || 503)
  }

  loadBalancer.clearAccountFailure(account.id)
  proxyStatusManager.recordRequestSuccess(latency)
  storeManager.updateAccount(account.id, {
    lastUsed: Date.now(),
    requestCount: (account.requestCount || 0) + 1,
    todayUsed: (account.todayUsed || 0) + 1,
  })
  storeManager.recordRequestInStats(true, latency, args.model, provider.id, account.id)
  storeManager.addRequestLog({
    timestamp: startedAt,
    status: 'success',
    statusCode: 200,
    method: 'POST',
    url: '/v1/search/ai',
    model: args.model,
    actualModel,
    providerId: provider.id,
    providerName: provider.name,
    accountId: account.id,
    accountName: account.name,
    requestBody: JSON.stringify(args.requestBody),
    userInput: args.query,
    responseStatus: 200,
    responseBody: result.body ? JSON.stringify(result.body) : undefined,
    latency,
    isStream: false,
  })

  return {
    answer: extractAssistantText(result.body),
    provider: { id: provider.id, name: provider.name },
    account: { id: account.id, name: account.name },
    model: actualModel,
    raw: result.body,
  }
}

function getChatProviders(): Provider[] {
  return storeManager.getProviders().filter(provider =>
    provider.enabled && (provider.capabilities?.includes('chat') || !provider.capabilities)
  )
}

function normalizeAiSearchTargets(body: Record<string, any>): Array<{ providerId?: string; accountId?: string; model: string }> {
  if (Array.isArray(body.targets) && body.targets.length > 0) {
    return body.targets
      .map((target: any) => ({
        providerId: target.providerId ? String(target.providerId) : undefined,
        accountId: target.accountId ? String(target.accountId) : undefined,
        model: target.model ? String(target.model) : '',
      }))
      .filter(target => target.model)
  }

  const providerIds = Array.isArray(body.providerIds)
    ? body.providerIds.map((id: unknown) => String(id)).filter(Boolean)
    : body.providerId
      ? [String(body.providerId)]
      : []

  if (providerIds.length > 0) {
    const providers = getChatProviders()
    return providerIds.map(providerId => {
      const provider = providers.find(item => item.id === providerId)
      return {
        providerId,
        accountId: body.accountId ? String(body.accountId) : undefined,
        model: body.model && provider?.supportedModels?.includes(String(body.model))
          ? String(body.model)
          : provider?.supportedModels?.[0] || String(body.model || ''),
      }
    }).filter(target => target.model)
  }

  if (body.model && typeof body.model === 'string') {
    return [{ model: body.model }]
  }

  return getChatProviders()
    .map(provider => ({
      providerId: provider.id,
      model: provider.supportedModels?.[0] || '',
    }))
    .filter(target => target.model)
}

export async function handleSearchMegaEngines(ctx: Context): Promise<void> {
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
}

export async function handleSearchStats(ctx: Context): Promise<void> {
  ctx.body = searchGateway.stats()
}

export async function handleSearchCacheStats(ctx: Context): Promise<void> {
  ctx.body = searchGateway.stats().cache
}

export async function handleSearchCircuitBreakers(ctx: Context): Promise<void> {
  ctx.body = searchGateway.stats().circuit_breakers
}

export async function handleSearchBrowserViewStatus(ctx: Context): Promise<void> {
  const source = ctx.query.source === 'fetch' ? 'fetch' : 'search'
  ctx.body = browserViewManager.getSnapshot(source)
}

export async function handleSearchRecentLogs(ctx: Context): Promise<void> {
  const limit = Math.min(Math.max(Number(ctx.query.limit || 20), 1), 100)
  const allSearchLogs = storeManager.getRequestLogs().filter((log) => {
    const path = log.url || ''
    return path.startsWith('/v1/search')
      || path.startsWith('/v1/ext/search')
      || path === '/v1/ext/fetch'
  })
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
      details: log.details,
  }))
  ctx.body = {
    total: allSearchLogs.length,
    logs,
  }
}

export async function handleMegaSearchRoute(ctx: Context): Promise<void> {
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
}

export async function handleAiSearchRoute(ctx: Context): Promise<void> {
  const startedAt = Date.now()
  const body = (ctx.request.body || {}) as Record<string, any>
  let query: SearchQuery | undefined
  try {
    const parsed = parseQuery(ctx, body)
    query = { ...parsed, engines: [] }
    const targets = normalizeAiSearchTargets(body)
    if (targets.length === 0) {
      throw new SearchError(SearchErrorReason.NoEngines, 'AI Search requires at least one enabled chat provider/model', 503)
    }

    const responses = await Promise.all(targets.map(async target => {
      try {
        const ai = await callAiProvider({
          ctx,
          model: target.model,
          providerId: target.providerId,
          accountId: target.accountId,
          query: query!.text,
          requestBody: body,
        })
        return {
          ok: true,
          answer: ai.answer,
          provider: ai.provider,
          account: ai.account,
          model: ai.model,
          raw: body.includeRaw ? ai.raw : undefined,
        }
      } catch (error) {
        const searchError = error instanceof SearchError
          ? error
          : new SearchError(SearchErrorReason.EngineUnavailable, error instanceof Error ? error.message : String(error), 503)
        return {
          ok: false,
          answer: '',
          provider: target.providerId ? { id: target.providerId, name: target.providerId } : null,
          account: target.accountId ? { id: target.accountId, name: target.accountId } : null,
          model: target.model,
          error: {
            reason: searchError.reason,
            message: searchError.message,
            status: searchError.status,
          },
        }
      }
    }))

    const successful = responses.filter(item => item.ok)

    ctx.body = {
      query: query.text,
      mode: 'provider_web_search',
      answer: successful[0]?.answer || null,
      provider: successful[0]?.provider || null,
      model: successful[0]?.model || null,
      responses,
      provider_status: responses.map(item => ({
        ok: item.ok,
        provider: item.provider,
        model: item.model,
        error: item.error,
      })),
    }
    recordSearchLog(ctx, {
      startedAt,
      status: successful.length > 0 ? 'success' : 'error',
      statusCode: 200,
      requestBody: JSON.stringify(body),
      responseBody: JSON.stringify(ctx.body),
      errorMessage: successful.length > 0 ? undefined : 'All AI search providers failed',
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
}

export async function handleEngineSearchRoute(ctx: Context): Promise<void> {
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
}

export async function handleSearchPostRoute(ctx: Context): Promise<void> {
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
}

router.get('/mega/engines', handleSearchMegaEngines)
router.get('/stats', handleSearchStats)
router.get('/stats/cache', handleSearchCacheStats)
router.get('/stats/circuit-breakers', handleSearchCircuitBreakers)
router.get('/browser-view/status', handleSearchBrowserViewStatus)
router.get('/logs/recent', handleSearchRecentLogs)
router.get('/mega/:action', handleMegaSearchRoute)
router.post('/ai', handleAiSearchRoute)
router.get('/:engine/:action', handleEngineSearchRoute)
router.post('/', handleSearchPostRoute)

export default router

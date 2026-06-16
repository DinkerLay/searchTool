import { useEffect, useMemo, useRef, useState } from 'react'
import { Search as SearchIcon, Loader2, Copy, Globe, Newspaper, ImageIcon, Monitor, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Discovery, type DiscoveryTabValue } from '../../../extensions/discovery/renderer/pages/Discovery'
import { DiscoveryAdvancedPanel } from '../../../extensions/discovery/renderer/components/DiscoveryAdvancedPanel'
import { resolveDiscoveryModelSelection } from '../../../extensions/discovery/shared/modelPresets'
import { DEFAULT_DISCOVERY_AI_MODELS } from '../../../extensions/discovery/shared/types'
import { appendDiscoverySearchParams } from '../../../extensions/discovery/shared/searchParams'

type SearchAction = 'search' | 'news' | 'image'
type SearchMode = 'fast' | 'any' | 'balanced'
type Engine = 'bing' | 'baidu' | 'duckduckgo' | 'google' | 'yandex' | 'ecosia'
type FetchQuality = {
  score: number
  signals: string[]
}

type FetchResponse = {
  ok?: boolean
  url?: string
  title?: string
  site_name?: string
  publisher?: string
  original_source_url?: string
  published_at?: string
  byline?: string
  excerpt?: string
  final_url?: string
  markdown?: string
  text?: string
  html?: string
  links?: Array<{ text: string; url: string }>
  content_type?: string
  fetch_method?: string
  actions_taken?: string[]
  quality?: FetchQuality
  error?: string
  message?: string
}

type CaptchaNotice = {
  reason: 'captcha_required'
  message: string
  verify_url?: string
  verify_partition?: string
  verify_proxy_mode?: 'system' | 'none'
  engine?: string
  action?: string
}

type SearchEnvelope = {
  query?: { text: string; engines_requested: Engine[] }
  meta?: {
    request_id: string
    took_ms: number
    engines_responded?: Engine[]
    engines_failed: Engine[]
    engine_errors?: Array<{ engine: Engine; error: string; message?: string }>
  }
  results?: Array<{
    id: string
    rank: number
    type: string
    title: string
    url: string
    display_url: string
    snippet: string
    domain: string
    engine: Engine
    source?: string
    published_at?: string
  }>
  clusters?: Array<{
    id: string
    title: string
    canonical_url: string
    engines_count: number
    score: number
  }>
  error?: string
  message?: string
  reason?: string
}

type BrowserViewStatus = {
  active: boolean
  mode: string
  engine?: Engine | 'fetch'
  action?: SearchAction | 'read'
  url?: string
  partition?: string
  status?: string
  message?: string
  proxyMode?: 'system' | 'none'
  resolvedProxy?: string
  updatedAt: number
}

type AiSearchResponse = {
  query?: string
  mode?: string
  answer: string | null
  responses?: Array<{
    ok: boolean
    answer: string
    provider?: { id: string; name: string } | null
    account?: { id: string; name: string } | null
    model?: string
    error?: { reason?: string; message?: string; status?: number }
  }>
  provider_status?: Array<{
    ok: boolean
    provider?: { id: string; name: string } | null
    model?: string
    error?: { reason?: string; message?: string; status?: number }
  }>
  citations: Array<{
    index: number
    title: string
    url: string
    snippet: string
    engine: Engine
    domain: string
    source?: string
    published_at?: string
  }>
  provider?: { id: string; name: string } | null
  account?: { id: string; name: string } | null
  model?: string
  search?: SearchEnvelope | null
  source_status?: { ok: boolean; reason?: string; message?: string; status?: number }
  message?: string
  error?: string
}

const ENGINES: Engine[] = ['bing', 'baidu', 'duckduckgo', 'google', 'yandex', 'ecosia']
const QUERY_POOL = [
  'TypeScript decorators',
  'Electron BrowserWindow documentation',
  'OpenAI API streaming',
  'Vite React TypeScript',
  'Node.js URLSearchParams',
  'Rust async runtime',
  '天气 API 示例',
  'TypeScript 泛型 教程',
  'Electron 托盘 应用',
]

function pickRandomQuery(): string {
  return QUERY_POOL[Math.floor(Math.random() * QUERY_POOL.length)]
}

function BrowserViewStatusCard({ title, browserView }: { title: string; browserView: BrowserViewStatus | null }) {
  const updatedLabel = browserView?.updatedAt
    ? new Date(browserView.updatedAt).toLocaleTimeString()
    : '-'

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Monitor className="h-4 w-4" />
        {title}
      </h3>
      <div className="mt-3 space-y-2 text-xs text-muted-foreground">
        <div>Mode: {browserView?.mode || 'hidden'}</div>
        <div>Status: {browserView?.status || 'idle'}</div>
        <div>Engine: {browserView?.engine || '-'}</div>
        <div>Action: {browserView?.action || '-'}</div>
        <div>Proxy mode: {browserView?.proxyMode || 'system'}</div>
        <div>Active: {browserView?.active ? 'yes' : 'no'}</div>
        <div>Updated: {updatedLabel}</div>
        {browserView?.partition && <div className="break-all">Partition: {browserView.partition}</div>}
        {browserView?.resolvedProxy && <div className="break-all">Resolved proxy: {browserView.resolvedProxy}</div>}
        {browserView?.message && <div>Message: {browserView.message}</div>}
        {browserView?.url && <div className="break-all">URL: {browserView.url}</div>}
      </div>
    </div>
  )
}

export function Search() {
  const [tab, setTab] = useState<DiscoveryTabValue>('search')
  const [query, setQuery] = useState(pickRandomQuery)
  const [action, setAction] = useState<SearchAction>('search')
  const [mode, setMode] = useState<SearchMode>('balanced')
  const [mega, setMega] = useState(true)
  const [engines, setEngines] = useState<Engine[]>(['bing', 'baidu', 'duckduckgo'])
  const [limit, setLimit] = useState(10)
  const [dedupe, setDedupe] = useState(true)
  const [merge, setMerge] = useState(true)
  const [loading, setLoading] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SearchEnvelope | null>(null)
  const [aiResult, setAiResult] = useState<AiSearchResponse | null>(null)
  const [searchBrowserView, setSearchBrowserView] = useState<BrowserViewStatus | null>(null)
  const [fetchBrowserView, setFetchBrowserView] = useState<BrowserViewStatus | null>(null)
  const [proxyBase, setProxyBase] = useState('http://127.0.0.1:8080')
  const [proxyReady, setProxyReady] = useState(false)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [selectedAiModels, setSelectedAiModels] = useState<string[]>([])
  const [unavailableAiModels, setUnavailableAiModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [fetchLoading, setFetchLoading] = useState(false)
  const [fetchResult, setFetchResult] = useState<FetchResponse | null>(null)
  const [captchaNotice, setCaptchaNotice] = useState<CaptchaNotice | null>(null)
  const [captchaNoticeSource, setCaptchaNoticeSource] = useState<'search' | 'fetch' | null>(null)
  const [fetchMode, setFetchMode] = useState<'readable' | 'full'>('readable')
  const [fetchFormat, setFetchFormat] = useState<'markdown' | 'text' | 'html'>('markdown')
  const [fetchRender, setFetchRender] = useState<'auto' | 'http' | 'browser'>('auto')
  const [fetchMaxChars, setFetchMaxChars] = useState(12000)
  const [fetchTimeoutMs, setFetchTimeoutMs] = useState(30000)
  const [fetchIncludeLinks, setFetchIncludeLinks] = useState(true)
  const [fetchIncludeImages, setFetchIncludeImages] = useState(false)
  const [lang, setLang] = useState('')
  const [region, setRegion] = useState('')
  const [dateWindow, setDateWindow] = useState('')
  const [siteFilter, setSiteFilter] = useState('')
  const [fileType, setFileType] = useState('')
  const [timeoutMs, setTimeoutMs] = useState(12000)
  const fetchVerificationAutoOpenKeyRef = useRef<string | null>(null)

  const applyModelSelection = (models: string[], requestedModels?: string[]) => {
    const uniqueModels = Array.from(new Set(models.filter(Boolean)))
    const resolved = resolveDiscoveryModelSelection(
      uniqueModels,
      requestedModels && requestedModels.length > 0 ? requestedModels : DEFAULT_DISCOVERY_AI_MODELS,
    )
    setAvailableModels(uniqueModels)
    setSelectedAiModels(resolved.selected)
    setUnavailableAiModels(resolved.unavailable)
  }

  const refreshAvailableModels = async (requestedModels?: string[]) => {
    setModelsLoading(true)
    try {
      const providerGetter = window.electronAPI?.providers?.getAll
      const providers = providerGetter ? await providerGetter() : []
      const enabledChatProviders = providers.filter(provider => provider.enabled && (provider.capabilities?.includes('chat') || !provider.capabilities))
      const providerModels = Array.from(new Set(enabledChatProviders.flatMap(provider => provider.supportedModels || [])))

      if (providerModels.length > 0) {
        applyModelSelection(providerModels, requestedModels)
        return
      }

      if (!proxyReady) {
        return
      }

      const response = await fetch(`${proxyBase}/v1/models`)
      const data = await response.json()
      const models = Array.isArray(data.data) ? data.data.map((item: any) => item.id).filter(Boolean) : []
      applyModelSelection(models, requestedModels)
    } finally {
      setModelsLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function initializeProxy() {
      try {
        const config = await window.electronAPI?.config?.get?.()
        const host = config?.proxyHost || '127.0.0.1'
        const port = Number(config?.proxyPort || 8080)
        if (!cancelled) {
          setProxyBase(`http://${host}:${port}`)
        }

        if (!window.electronAPI?.proxy?.getStatus || !window.electronAPI?.proxy?.start) {
          if (!cancelled) setProxyReady(true)
          return
        }

        const status = await window.electronAPI.proxy.getStatus()
        if (status?.isRunning) {
          if (!cancelled) setProxyReady(true)
          return
        }

        const started = await window.electronAPI.proxy.start(port)
        if (!cancelled) {
          setProxyReady(started)
          if (!started) {
            setError('Proxy service is not running. Start the proxy from Proxy Settings, then try Search again.')
          }
        }
      } catch (err) {
        if (!cancelled) {
          setProxyReady(false)
          setError(err instanceof Error ? err.message : String(err))
        }
      }
    }

    initializeProxy()
    refreshAvailableModels().catch(() => {})

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!proxyReady) return
    if (availableModels.length > 0) return
    refreshAvailableModels(selectedAiModels)
      .catch(() => {})
  }, [availableModels.length, proxyBase, proxyReady, selectedAiModels])

  useEffect(() => {
    if (!proxyReady) return
    let cancelled = false

    const updateBrowserViewStatus = async () => {
      try {
        const [searchStatus, fetchStatus] = await Promise.all([
          fetch(`${proxyBase}/v1/search/browser-view/status`).then(res => res.json()),
          fetch(`${proxyBase}/v1/search/browser-view/status?source=fetch`).then(res => res.json()),
        ])
        if (cancelled) return
        setSearchBrowserView(searchStatus)
        setFetchBrowserView(fetchStatus)
      } catch {
        // keep the last known snapshot visible
      }
    }

    void updateBrowserViewStatus()
    const timer = window.setInterval(() => {
      void updateBrowserViewStatus()
    }, 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [proxyBase, proxyReady])

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams()
    appendDiscoverySearchParams(params, {
      text: query,
      limit,
      dedupe,
      merge,
      lang: lang || undefined,
      region: region || undefined,
      date: dateWindow || undefined,
      site: siteFilter || undefined,
      file: fileType || undefined,
      timeoutMs,
    })
    if (mega) {
      params.set('engines', engines.join(','))
      params.set('mode', mode)
      return `${proxyBase}/v1/search/mega/${action}?${params.toString()}`
    }
    const engine = engines[0] || 'bing'
    return `${proxyBase}/v1/search/${engine}/${action}?${params.toString()}`
  }, [action, dateWindow, dedupe, engines, fileType, lang, limit, mega, merge, mode, proxyBase, query, region, siteFilter, timeoutMs])

  const discoveryApiUrl = useMemo(() => {
    if (tab === 'ai-search') return `${proxyBase}/v1/search/ai`
    if (tab === 'fetch') return `${proxyBase}/v1/ext/fetch`
    return apiUrl
  }, [apiUrl, proxyBase, tab])

  const runSearch = async (): Promise<SearchEnvelope | null> => {
    if (!proxyReady) {
      setError('Proxy service is still starting. Please try again in a moment.')
      return null
    }
    setLoading(true)
    setError(null)
    setCaptchaNotice(null)
    setCaptchaNoticeSource(null)
    try {
      const response = await fetch(apiUrl)
      const data = await response.json()
      setResult(data)
      if (!response.ok) {
        if (data?.reason === 'captcha_required') {
          setCaptchaNotice(data)
          setCaptchaNoticeSource('search')
        }
        setError(data.message || data.reason || 'Search failed')
        return null
      }
      return data
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return null
    } finally {
      setLoading(false)
    }
  }

  const runAiSearch = async () => {
    if (!proxyReady) {
      setError('Proxy service is still starting. Please try again in a moment.')
      return
    }
    setAiLoading(true)
    setAiResult(null)
    setError(null)
    setCaptchaNotice(null)
    setCaptchaNoticeSource(null)
    try {
      const response = await fetch(`${proxyBase}/v1/search/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: query,
          action,
          engines: mega ? engines : undefined,
          engine: mega ? undefined : engines[0],
          mode,
          limit,
          dedupe,
          merge,
          model: selectedAiModels[0],
          targets: selectedAiModels.map(model => ({ model })),
          language: lang || undefined,
          region: region || undefined,
          timeWindow: dateWindow || undefined,
          web_search_options: {
            language: lang || undefined,
            region: region || undefined,
            time_window: dateWindow || undefined,
            max_sources: limit,
          },
        }),
      })
      const data = await response.json()
      setAiResult(data)
      if (data?.search) {
        setResult(data.search)
      }
      if (!response.ok) {
        setError(data?.error?.message || data?.message || 'AI Search failed')
        return
      }
      if (!data.answer && data.message) {
        setError(data.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setAiLoading(false)
    }
  }

  const runFetch = async () => {
    if (!proxyReady) {
      setError('Proxy service is still starting. Please try again in a moment.')
      return
    }
    setFetchLoading(true)
    fetchVerificationAutoOpenKeyRef.current = null
    setFetchResult(null)
    setError(null)
    setCaptchaNotice(null)
    setCaptchaNoticeSource(null)
    try {
      const response = await fetch(`${proxyBase}/v1/ext/fetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: query,
          mode: fetchMode,
          format: fetchFormat,
          render: fetchRender,
          maxChars: fetchMaxChars,
          includeLinks: fetchIncludeLinks,
          includeImages: fetchIncludeImages,
          timeoutMs: fetchTimeoutMs,
          proxyMode: 'system',
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        if (data?.reason === 'captcha_required') {
          setCaptchaNotice(data)
          setCaptchaNoticeSource('fetch')
          setFetchResult(null)
          return
        }
        setError(data?.message || data?.error || 'Fetch failed')
        setFetchResult(null)
        return
      }
      setFetchResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setFetchLoading(false)
    }
  }

  const toggleEngine = (engine: Engine) => {
    setEngines((current) => {
      if (!mega) return [engine]
      if (current.includes(engine)) {
        const next = current.filter(item => item !== engine)
        return next.length ? next : current
      }
      return [...current, engine]
    })
  }

  const toggleAiModel = (model: string) => {
    setSelectedAiModels((current) => {
      if (current.includes(model)) {
        const next = current.filter(item => item !== model)
        return next.length ? next : current
      }
      return [...current, model]
    })
  }

  const aiResponses = aiResult?.responses?.length
    ? aiResult.responses
    : aiResult
      ? [{
        ok: Boolean(aiResult.answer),
        answer: aiResult.answer || aiResult.message || '',
        provider: aiResult.provider,
        model: aiResult.model,
        error: aiResult.source_status?.ok === false ? aiResult.source_status : undefined,
      }]
      : []

  const openCaptchaVerificationWindow = async () => {
    if (!captchaNotice?.verify_url) return
    const payload = {
      url: captchaNotice.verify_url,
      partition: captchaNotice.verify_partition,
      proxyMode: captchaNotice.verify_proxy_mode || 'system',
      title: 'Chat2API Verification',
    } as const
    try {
      const openVerificationWindow = window.electronAPI?.app?.openVerificationWindow
      if (!openVerificationWindow) {
        throw new Error('Verification window bridge is not available. Restart Chat2API to apply the latest update.')
      }
      await openVerificationWindow(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    if (captchaNoticeSource !== 'fetch') return
    if (!captchaNotice?.verify_url || captchaNotice.reason !== 'captcha_required') return

    const autoOpenKey = [
      captchaNotice.verify_url,
      captchaNotice.verify_partition || '',
      captchaNotice.verify_proxy_mode || 'system',
    ].join('|')

    if (fetchVerificationAutoOpenKeyRef.current === autoOpenKey) {
      return
    }

    fetchVerificationAutoOpenKeyRef.current = autoOpenKey
    void openCaptchaVerificationWindow()
  }, [captchaNotice, captchaNoticeSource])

  const toolbar = (
    <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && (tab === 'ai-search' ? runAiSearch() : tab === 'fetch' ? runFetch() : runSearch())}
              className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
              placeholder={tab === 'fetch' ? 'URL to fetch' : 'Search query'}
            />
            <Button variant="outline" onClick={() => setQuery(pickRandomQuery())}>Random</Button>
          </div>
          <Button onClick={tab === 'ai-search' ? runAiSearch : tab === 'fetch' ? runFetch : runSearch} disabled={!proxyReady || loading || aiLoading || fetchLoading || !query.trim() || (tab === 'ai-search' && selectedAiModels.length === 0)}>
            {loading || aiLoading || fetchLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : tab === 'ai-search' ? <Sparkles className="mr-2 h-4 w-4" /> : <SearchIcon className="mr-2 h-4 w-4" />}
            {tab === 'ai-search' ? 'AI Search' : tab === 'fetch' ? 'Fetch' : 'Search'}
          </Button>
        </div>

        {tab === 'search' && (
          <>
            <div className="mt-4 flex flex-wrap gap-3">
              {([
                ['search', Globe, 'Web'],
                ['news', Newspaper, 'News'],
                ['image', ImageIcon, 'Image'],
              ] as const).map(([value, Icon, label]) => (
                <button
                  key={value}
                  onClick={() => setAction(value)}
                  className={`inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm ${action === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <label className="space-y-2 text-sm">
                <span className="text-muted-foreground">Provider</span>
                <select value={mega ? 'mega' : 'single'} onChange={(e) => setMega(e.target.value === 'mega')} className="h-10 w-full rounded-md border border-input bg-background px-3">
                  <option value="mega">Mega</option>
                  <option value="single">Selected provider</option>
                </select>
              </label>
              <label className="space-y-2 text-sm">
                <span className="text-muted-foreground">Mega strategy</span>
                <select value={mode} onChange={(e) => setMode(e.target.value as SearchMode)} className="h-10 w-full rounded-md border border-input bg-background px-3" disabled={!mega}>
                  <option value="balanced">Balanced</option>
                  <option value="fast">Fast</option>
                  <option value="any">Any</option>
                </select>
              </label>
              <label className="space-y-2 text-sm">
                <span className="text-muted-foreground">Limit</span>
                <input type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="h-10 w-full rounded-md border border-input bg-background px-3" />
              </label>
              <div className="flex items-end gap-4 text-sm">
                <label className="flex h-10 items-center gap-2">
                  <input type="checkbox" checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} />
                  Dedupe
                </label>
                <label className="flex h-10 items-center gap-2">
                  <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} />
                  Merge
                </label>
              </div>
            </div>
          </>
        )}

        {tab === 'ai-search' && (
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground">AI search models</span>
              <Button type="button" variant="outline" onClick={() => refreshAvailableModels(selectedAiModels)} disabled={aiLoading || fetchLoading}>
                Refresh models
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {modelsLoading && availableModels.length === 0 && <span className="text-muted-foreground">Loading models...</span>}
              {!modelsLoading && availableModels.length === 0 && (
                <span className="text-muted-foreground">No models available. Add or enable a provider account first.</span>
              )}
              {availableModels.map(model => (
                <button
                  key={model}
                  type="button"
                  onClick={() => toggleAiModel(model)}
                  className={`rounded-md border px-3 py-2 text-sm ${selectedAiModels.includes(model) ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background'}`}
                >
                  {model}
                </button>
              ))}
            </div>
            {unavailableAiModels.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {unavailableAiModels.map(model => (
                  <span key={model} className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-400">
                    {model} unavailable
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'search' && (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              {ENGINES.map((engine) => (
                <button
                  key={engine}
                  onClick={() => toggleEngine(engine)}
                  className={`rounded-md border px-3 py-2 text-sm capitalize ${engines.includes(engine) ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background'}`}
                >
                  {engine}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-md bg-muted px-3 py-2 font-mono text-xs text-muted-foreground break-all">
              {apiUrl}
            </div>
          </>
        )}
        {!proxyReady && (
          <div className="mt-3 text-xs text-muted-foreground">Proxy service is starting...</div>
        )}
      </div>
  )

  const aiSearchContent = (
    <div className="space-y-4">
      {error && tab === 'ai-search' && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {aiResult ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-1 text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                AI Search
              </span>
              <span>Model web search</span>
              <span>{aiResponses.filter(item => item.ok).length}/{aiResponses.length} models ok</span>
            </div>
          </div>
          {aiResponses.map((item, index) => (
            <div key={`${item.provider?.id || 'provider'}-${item.model || index}`} className="rounded-lg border border-border bg-card p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-medium text-foreground">AI Answer</h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {item.provider && <span>{item.provider.name}</span>}
                  {item.model && <span>{item.model}</span>}
                  <span className={item.ok ? 'text-green-500' : 'text-destructive'}>{item.ok ? 'ok' : 'failed'}</span>
                </div>
              </div>
              <div className="whitespace-pre-wrap text-sm leading-6 text-foreground">
                {item.ok ? item.answer || '没有生成回答。' : item.error?.message || 'AI provider failed.'}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground">
          Select one or more models, then run AI Search.
        </div>
      )}
    </div>
  )

  const searchContent = (
      <>
      {error && tab === 'search' && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {captchaNotice && tab === 'search' && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
          <div className="font-medium text-foreground">Human verification required</div>
          <div className="mt-1 text-muted-foreground">
            {captchaNotice.engine ? `${captchaNotice.engine} ` : ''}{captchaNotice.action ? `${captchaNotice.action} ` : ''}requires verification before Search can continue.
          </div>
          {captchaNotice.verify_url && (
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => void openCaptchaVerificationWindow()}
            >
              Open Verification Window
            </Button>
          )}
        </div>
      )}
      <DiscoveryAdvancedPanel
        title="Advanced search parameters"
        description="These values are appended directly to the engine-backed search request."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Language</span>
            <input value={lang} onChange={(event) => setLang(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3" placeholder="en-US" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Region</span>
            <input value={region} onChange={(event) => setRegion(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3" placeholder="us" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Date window</span>
            <input value={dateWindow} onChange={(event) => setDateWindow(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3" placeholder="d1, w1, m1" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Site filter</span>
            <input value={siteFilter} onChange={(event) => setSiteFilter(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3" placeholder="example.com" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">File type</span>
            <input value={fileType} onChange={(event) => setFileType(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3" placeholder="pdf" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Timeout (ms)</span>
            <input type="number" min={1000} max={60000} value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value) || 1000)} className="h-10 w-full rounded-md border border-input bg-background px-3" />
          </label>
        </div>
      </DiscoveryAdvancedPanel>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {(result?.results || []).map((item) => (
            <a key={`${item.engine}-${item.id}`} href={item.url} target="_blank" rel="noreferrer" className="block rounded-lg border border-border bg-card p-4 hover:border-primary/60">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded bg-muted px-2 py-0.5 uppercase">{item.engine}</span>
                <span>#{item.rank}</span>
                <span>{item.domain}</span>
                {item.published_at && <span>{item.published_at}</span>}
              </div>
              <h2 className="mt-2 text-base font-medium text-foreground">{item.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{item.snippet}</p>
              <div className="mt-2 text-xs text-primary">{item.display_url}</div>
            </a>
          ))}
          {result && (result.results || []).length === 0 && !loading && (
            <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground">No results returned.</div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-medium">Engine Status</h3>
            <div className="mt-3 space-y-2 text-sm">
              {(result?.meta?.engines_responded || []).map((engine) => (
                <div key={engine} className="flex justify-between">
                  <span className="capitalize">{engine}</span>
                  <span className="text-green-500">ok</span>
                </div>
              ))}
              {(result?.meta?.engine_errors || []).map((err) => (
                <div key={`${err.engine}-${err.error}`} className="rounded-md bg-muted p-2">
                  <div className="flex justify-between">
                    <span className="capitalize">{err.engine}</span>
                    <span className="text-destructive">{err.error}</span>
                  </div>
                  {err.message && <p className="mt-1 text-xs text-muted-foreground">{err.message}</p>}
                </div>
              ))}
              {result?.meta && <div className="pt-2 text-xs text-muted-foreground">Took {result.meta.took_ms}ms</div>}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-medium">Clusters</h3>
            <div className="mt-3 space-y-2">
              {(result?.clusters || []).slice(0, 8).map((cluster) => (
                <div key={cluster.id} className="rounded-md bg-muted p-2 text-xs">
                  <div className="font-medium text-foreground">{cluster.title}</div>
                  <div className="mt-1 text-muted-foreground">{cluster.engines_count} engines · score {cluster.score}</div>
                </div>
              ))}
            </div>
          </div>

          <BrowserViewStatusCard title="Browser View" browserView={searchBrowserView} />
        </aside>
      </div>
      </>
  )

  const fetchContent = (
    <div className="space-y-4">
      {error && tab === 'fetch' && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {captchaNotice && tab === 'fetch' && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
          <div className="font-medium text-foreground">Human verification required</div>
          <div className="mt-1 text-muted-foreground">
            Fetch is blocked until the target page is verified.
          </div>
          {captchaNotice.verify_url && (
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => void openCaptchaVerificationWindow()}
            >
              Open Verification Window
            </Button>
          )}
        </div>
      )}
      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-medium text-foreground">Fetch Result</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Fetch routes through <code className="font-mono">{proxyBase}/v1/ext/fetch</code> and returns LLM-friendly page content.
        </p>
      </div>
      <DiscoveryAdvancedPanel
        title="Fetch parameters"
        description="Control how the page is fetched and how much content is returned."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Mode</span>
            <select value={fetchMode} onChange={(event) => setFetchMode(event.target.value as 'readable' | 'full')} className="h-10 w-full rounded-md border border-input bg-background px-3">
              <option value="readable">Readable</option>
              <option value="full">Full</option>
            </select>
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Format</span>
            <select value={fetchFormat} onChange={(event) => setFetchFormat(event.target.value as 'markdown' | 'text' | 'html')} className="h-10 w-full rounded-md border border-input bg-background px-3">
              <option value="markdown">Markdown</option>
              <option value="text">Text</option>
              <option value="html">HTML</option>
            </select>
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Render</span>
            <select value={fetchRender} onChange={(event) => setFetchRender(event.target.value as 'auto' | 'http' | 'browser')} className="h-10 w-full rounded-md border border-input bg-background px-3">
              <option value="auto">Auto</option>
              <option value="http">HTTP</option>
              <option value="browser">Browser</option>
            </select>
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Max chars</span>
            <input type="number" min={1000} max={120000} value={fetchMaxChars} onChange={(event) => setFetchMaxChars(Number(event.target.value) || 1000)} className="h-10 w-full rounded-md border border-input bg-background px-3" />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-muted-foreground">Timeout (ms)</span>
            <input type="number" min={1000} max={120000} value={fetchTimeoutMs} onChange={(event) => setFetchTimeoutMs(Number(event.target.value) || 1000)} className="h-10 w-full rounded-md border border-input bg-background px-3" />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fetchIncludeLinks} onChange={(event) => setFetchIncludeLinks(event.target.checked)} />
            Include links
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fetchIncludeImages} onChange={(event) => setFetchIncludeImages(event.target.checked)} />
            Include images
          </label>
        </div>
      </DiscoveryAdvancedPanel>
      <BrowserViewStatusCard title="Fetch Browser View" browserView={fetchBrowserView} />
      {fetchResult && (
        <div className="rounded-lg border border-border bg-card p-5 text-sm">
          {fetchResult.title && <div className="text-base font-medium text-foreground">{fetchResult.title}</div>}
          {fetchResult.final_url && <div className="mt-2 break-all text-xs text-primary">{fetchResult.final_url}</div>}
          {(fetchResult.site_name || fetchResult.publisher || fetchResult.published_at || fetchResult.byline) && (
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {fetchResult.site_name && <span>{fetchResult.site_name}</span>}
              {fetchResult.publisher && <span>Publisher: {fetchResult.publisher}</span>}
              {fetchResult.published_at && <span>{fetchResult.published_at}</span>}
              {fetchResult.byline && <span>{fetchResult.byline}</span>}
            </div>
          )}
          {fetchResult.fetch_method && <div className="mt-2 text-xs text-muted-foreground">Method: {fetchResult.fetch_method}</div>}
          {fetchResult.content_type && <div className="text-xs text-muted-foreground">Content-Type: {fetchResult.content_type}</div>}
          {fetchResult.original_source_url && (
            <div className="mt-3 rounded-md bg-muted/60 p-3">
              <div className="text-xs font-medium text-foreground">Original source</div>
              <a
                href={fetchResult.original_source_url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block break-all text-xs text-primary hover:underline"
              >
                {fetchResult.original_source_url}
              </a>
            </div>
          )}
          {(fetchResult.actions_taken?.length || fetchResult.quality) && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded-md bg-muted/60 p-3">
                <div className="text-xs font-medium text-foreground">Actions taken</div>
                {fetchResult.actions_taken && fetchResult.actions_taken.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {fetchResult.actions_taken.map((actionTaken) => (
                      <span key={actionTaken} className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground">
                        {actionTaken}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-muted-foreground">No interaction actions reported.</div>
                )}
              </div>
              <div className="rounded-md bg-muted/60 p-3">
                <div className="text-xs font-medium text-foreground">Quality</div>
                {fetchResult.quality ? (
                  <>
                    <div className="mt-2 text-sm font-medium text-foreground">
                      {Math.round(fetchResult.quality.score * 100)}%
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {fetchResult.quality.signals.map((signal) => (
                        <span key={signal} className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground">
                          {signal}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="mt-2 text-xs text-muted-foreground">No extraction quality details reported.</div>
                )}
              </div>
            </div>
          )}
          {fetchResult.excerpt && <div className="mt-3 text-sm text-muted-foreground">{fetchResult.excerpt}</div>}
          {fetchResult.markdown && <pre className="mt-4 whitespace-pre-wrap rounded-md bg-muted p-3 text-xs text-foreground">{fetchResult.markdown}</pre>}
          {!fetchResult.markdown && fetchResult.text && <pre className="mt-4 whitespace-pre-wrap rounded-md bg-muted p-3 text-xs text-foreground">{fetchResult.text}</pre>}
          {!fetchResult.markdown && !fetchResult.text && fetchResult.html && <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs text-foreground">{fetchResult.html}</pre>}
          {fetchResult.links && fetchResult.links.length > 0 && (
            <div className="mt-4 space-y-2">
              <div className="text-xs font-medium text-muted-foreground">Links</div>
              <div className="space-y-1">
                {fetchResult.links.slice(0, 12).map((link) => (
                  <a key={`${link.url}-${link.text}`} href={link.url} target="_blank" rel="noreferrer" className="block break-all text-xs text-primary hover:underline">
                    {link.text || link.url}
                  </a>
                ))}
              </div>
            </div>
          )}
          {!fetchResult.markdown && !fetchResult.text && !fetchResult.html && (
            <div className="mt-4 text-muted-foreground">{fetchResult.message || fetchResult.error || 'No extracted content returned yet.'}</div>
          )}
        </div>
      )}
    </div>
  )

  return <Discovery
    title="Search"
    description="Discovery workspace for traditional search, model-native AI Search, and webpage fetch through the existing Chat2API proxy."
    headerAction={(
      <Button variant="outline" onClick={() => navigator.clipboard.writeText(discoveryApiUrl)}>
        <Copy className="mr-2 h-4 w-4" />
        Copy API URL
      </Button>
    )}
    activeTab={tab}
    onTabChange={setTab}
    toolbar={toolbar}
    searchContent={searchContent}
    aiSearchContent={aiSearchContent}
    fetchContent={fetchContent}
  />
}

export default Search

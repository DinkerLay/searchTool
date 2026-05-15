import { useEffect, useMemo, useState } from 'react'
import { Search as SearchIcon, Loader2, Copy, Globe, Newspaper, ImageIcon, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'

type SearchAction = 'search' | 'news' | 'image'
type SearchMode = 'fast' | 'any' | 'balanced'
type Engine = 'bing' | 'baidu' | 'duckduckgo' | 'google'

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
  engine?: Engine
  action?: SearchAction
  url?: string
  status?: string
  message?: string
  proxyMode?: 'system' | 'none'
  resolvedProxy?: string
  updatedAt: number
}

const ENGINES: Engine[] = ['bing', 'baidu', 'duckduckgo', 'google']
const QUERY_POOL = [
  'TypeScript decorators',
  'Electron BrowserWindow documentation',
  'OpenAI API streaming',
  'Vite React TypeScript',
  'Node.js URLSearchParams',
  'Chat2API GitHub',
  'Rust async runtime',
  '天气 API 示例',
  'TypeScript 泛型 教程',
  'Electron 托盘 应用',
]

function pickRandomQuery(): string {
  return QUERY_POOL[Math.floor(Math.random() * QUERY_POOL.length)]
}

export function Search() {
  const [query, setQuery] = useState(pickRandomQuery)
  const [action, setAction] = useState<SearchAction>('search')
  const [mode, setMode] = useState<SearchMode>('balanced')
  const [mega, setMega] = useState(true)
  const [engines, setEngines] = useState<Engine[]>(['bing', 'baidu', 'duckduckgo'])
  const [limit, setLimit] = useState(10)
  const [dedupe, setDedupe] = useState(true)
  const [merge, setMerge] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SearchEnvelope | null>(null)
  const [browserView, setBrowserView] = useState<BrowserViewStatus | null>(null)
  const [proxyBase, setProxyBase] = useState('http://127.0.0.1:8080')

  useEffect(() => {
    window.electronAPI?.config?.get?.().then((config: any) => {
      if (config?.proxyHost && config?.proxyPort) {
        setProxyBase(`http://${config.proxyHost}:${config.proxyPort}`)
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      fetch(`${proxyBase}/v1/search/browser-view/status`)
        .then(res => res.json())
        .then(setBrowserView)
        .catch(() => {})
    }, 1000)
    return () => window.clearInterval(timer)
  }, [proxyBase])

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams()
    params.set('text', query)
    params.set('limit', String(limit))
    params.set('dedupe', String(dedupe))
    params.set('merge', String(merge))
    if (mega) {
      params.set('engines', engines.join(','))
      params.set('mode', mode)
      return `${proxyBase}/v1/search/mega/${action}?${params.toString()}`
    }
    const engine = engines[0] || 'bing'
    return `${proxyBase}/v1/search/${engine}/${action}?${params.toString()}`
  }, [action, dedupe, engines, limit, mega, merge, mode, proxyBase, query])

  const runSearch = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(apiUrl)
      const data = await response.json()
      setResult(data)
      if (!response.ok) {
        setError(data.message || data.reason || 'Search failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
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

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Search</h1>
          <p className="text-sm text-muted-foreground">OpenSERP-style traditional search powered by Electron browser execution.</p>
        </div>
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(apiUrl)}>
          <Copy className="mr-2 h-4 w-4" />
          Copy API URL
        </Button>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && runSearch()}
              className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
              placeholder="Search query"
            />
            <Button variant="outline" onClick={() => setQuery(pickRandomQuery())}>Random</Button>
          </div>
          <Button onClick={runSearch} disabled={loading || !query.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <SearchIcon className="mr-2 h-4 w-4" />}
            Search
          </Button>
        </div>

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
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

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

          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <Monitor className="h-4 w-4" />
              Browser View
            </h3>
            <div className="mt-3 space-y-2 text-xs text-muted-foreground">
              <div>Mode: {browserView?.mode || 'hidden'}</div>
              <div>Status: {browserView?.status || 'idle'}</div>
              <div>Engine: {browserView?.engine || '-'}</div>
              <div>Action: {browserView?.action || '-'}</div>
              <div>Proxy mode: {browserView?.proxyMode || 'system'}</div>
              {browserView?.resolvedProxy && <div className="break-all">Resolved proxy: {browserView.resolvedProxy}</div>}
              {browserView?.message && <div>Message: {browserView.message}</div>}
              {browserView?.url && <div className="break-all">URL: {browserView.url}</div>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

export default Search

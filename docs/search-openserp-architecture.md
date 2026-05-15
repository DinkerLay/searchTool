# Traditional Search Architecture Based on OpenSERP

## Purpose

This document is the implementation contract for adding traditional search to Chat2API.

Chat2API already has a working local proxy, provider management, account management, API key validation, request logs, statistics, Electron UI, and Electron browser capability. The search feature must reuse that outer product shell, but the search proxy mechanism must follow OpenSERP's architecture:

- dedicated engine endpoints
- mega search aggregation
- mode-based execution
- dedupe and merge
- clusters
- structured response envelopes
- cache, timeout, retry, and circuit-breaker style resilience
- browser-backed engine execution

OpenSERP has been cloned for reference at:

```text
.reference/openserp
```

The implementation must not embed or run the Go OpenSERP service as a dependency in v1. It should port the architecture and response model into Chat2API's TypeScript/Electron main process.

## Reference Mapping

Use these OpenSERP files as the primary reference points:

| OpenSERP file | Purpose to port |
| --- | --- |
| `.reference/openserp/core/server.go` | Dedicated engine routes, mega routes, health/stats route shape |
| `.reference/openserp/core/response.go` | Query echo, metadata, pagination, envelope |
| `.reference/openserp/core/result.go` | Normalized result and image result schema |
| `.reference/openserp/core/clusters.go` | URL clustering, occurrences, score |
| `.reference/openserp/core/cache.go` | Cache key and TTL behavior |
| `.reference/openserp/core/resilient.go` | Retry/circuit-breaker orchestration ideas |
| `.reference/openserp/google`, `baidu`, `bing`, `duckduckgo` | URL builders, selectors, parser tests, fixture strategy |

Do not copy large code blocks. Reimplement the same concepts in TypeScript.

## Current Chat2API Integration Points

Search must integrate with the existing proxy service rather than create a second server.

Existing chat flow:

```text
/v1/chat/completions
  -> route validation
  -> model/provider/account selection
  -> RequestForwarder
  -> provider adapter
  -> OpenAI-compatible response
  -> request logs/statistics
```

New search flow:

```text
/v1/search/*
  -> route validation
  -> search query parsing
  -> SearchGateway
  -> SearchEngine adapter
  -> Electron browser runner
  -> extractor
  -> OpenSERP-like envelope
  -> request logs/statistics
```

Reuse these existing outer mechanisms:

- Koa proxy server and route registration
- API key middleware
- CORS/body parser/error handling
- `storeManager.addLog`
- request log persistence
- provider/account enabled state and usage counters where practical
- renderer navigation/layout/i18n patterns

Do not route search through `RequestForwarder.forwardChatCompletion`. Search gets its own gateway and forwarder, parallel to chat.

## Proposed Module Layout

```text
src/main/search/
  core/
    types.ts
    errors.ts
    response.ts
    normalize.ts
    clusters.ts
    cache.ts
    resilience.ts
  browser/
    BrowserRunner.ts
    BrowserPool.ts
    BrowserViewManager.ts
    waiters.ts
    artifacts.ts
  engines/
    SearchEngine.ts
    registry.ts
    bing/
      url.ts
      selectors.ts
      extractor.ts
      engine.ts
    baidu/
    duckduckgo/
    google/
  mega/
    MegaSearch.ts
    merge.ts
  routes/
    search.ts
  management/
    stats.ts
```

Renderer additions:

```text
src/renderer/src/pages/Search.tsx
src/renderer/src/components/search/
  SearchToolbar.tsx
  SearchResults.tsx
  EngineStatusPanel.tsx
  ClusterPanel.tsx
  BrowserViewPanel.tsx
  SearchSettingsPanel.tsx
```

Tests and harness:

```text
tests/search/
  parser/
  fixtures/
  unit/
tests/e2e/
  search_api_e2e.ts
  search_real_browser_e2e.ts
  search_ui_e2e.ts
tests/artifacts/search/
```

## Core Types

Search should use OpenSERP-like names and shapes.

```ts
export type SearchAction = 'search' | 'news' | 'image'
export type SearchMode = 'fast' | 'any' | 'balanced'
export type SearchEngineId = 'bing' | 'baidu' | 'duckduckgo' | 'google' | 'yandex' | 'ecosia'

export interface SearchQuery {
  text: string
  lang?: string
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

export interface SearchResult {
  id: string
  rank: number
  type: 'organic' | 'ad' | 'featured_snippet' | 'news' | 'image' | 'video' | 'local' | 'answer_box'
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
    engine_errors?: Array<{ engine: SearchEngineId; error: string; message?: string }>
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
```

Image search should use an image-specific result shape later. For v1, `image` can be added after web/news are stable.

## Provider Model

Use the existing Chat2API provider system as the management shell, but search engines follow OpenSERP execution internally.

Extend provider types minimally:

```ts
export type ProviderCapability = 'chat' | 'search'

export interface Provider {
  capabilities?: ProviderCapability[]
  searchConfig?: {
    engine?: SearchEngineId
    supportedActions?: SearchAction[]
    defaultLang?: string
    defaultRegion?: string
    timeoutMs?: number
    cacheTtlMs?: number
    proxyMode?: 'system' | 'none'
    useBrowserProfile?: boolean
    viewModeEnabled?: boolean
  }
}
```

Defaults:

- existing providers normalize to `capabilities: ['chat']`
- new built-in search providers use `capabilities: ['search']`
- search providers can have one default account created automatically so current usage counters and daily limits can still work

Built-in v1 search providers:

```text
search-bing        -> engine: bing
search-baidu       -> engine: baidu
search-duckduckgo  -> engine: duckduckgo
search-google      -> engine: google
search-yandex      -> engine: yandex
search-ecosia      -> engine: ecosia
```

Supported actions:

```text
bing: web, news
baidu: web, news
duckduckgo: web, news if stable; otherwise web with structured unsupported for news
google: web, news
yandex: web
ecosia: web
```

## Public API

Register search routes under the existing proxy server.

Dedicated engine endpoints:

```http
GET /v1/search/:engine/search?text=...&limit=10
GET /v1/search/:engine/news?text=...&limit=10
GET /v1/search/:engine/image?text=...&limit=10
```

Mega endpoints:

```http
GET /v1/search/mega/search?text=...&engines=bing,baidu,duckduckgo,google,yandex,ecosia&mode=balanced&dedupe=true&merge=true
GET /v1/search/mega/news?text=...&engines=bing,baidu,google&mode=balanced&dedupe=true&merge=true
GET /v1/search/mega/image?text=...&engines=bing,google&mode=balanced
GET /v1/search/mega/engines
```

POST endpoint:

```http
POST /v1/search
Content-Type: application/json

{
  "action": "search",
  "text": "query",
  "engines": ["bing", "baidu"],
  "mode": "balanced",
  "limit": 10,
  "dedupe": true,
  "merge": true
}
```

AI Search endpoint:

```http
POST /v1/search/ai
Content-Type: application/json

{
  "text": "TypeScript decorators",
  "action": "search",
  "engines": ["bing", "duckduckgo"],
  "mode": "balanced",
  "model": "DeepSeek-V3.2",
  "providerId": "deepseek"
}
```

The endpoint returns `answer`, `citations`, selected AI `provider`/`account`,
the raw traditional `search` envelope, and `source_status`. Captcha or
verification pages are acceptable only when returned as structured source
status/errors; they must not crash the route or renderer.

Stats/debug endpoints:

```http
GET /v1/search/stats
GET /v1/search/stats/cache
GET /v1/search/stats/circuit-breakers
```

All `/v1/search/*` endpoints must be protected by the existing API Key middleware when API key auth is enabled.

## Query Parameters

Match OpenSERP where possible:

| Parameter | Required | Meaning |
| --- | --- | --- |
| `text` | yes | Search query |
| `engines` | no | Comma-separated engine list for mega |
| `mode` | no | `fast`, `any`, `balanced`; default `balanced` |
| `dedupe` | no | Remove duplicate normalized URLs |
| `merge` | no | Build clusters and merge same canonical URL |
| `lang` | no | Language hint |
| `date` | no | Date range, OpenSERP style when engine supports it |
| `file` | no | File type filter where engine supports it |
| `site` | no | Site search |
| `limit` | no | Default 10, max 100 |
| `start` | no | Pagination offset |

## Engine Execution

Each engine implements:

```ts
interface SearchEngine {
  id: SearchEngineId
  name: string
  isInitialized(): boolean
  search(query: SearchQuery): Promise<SearchResult[]>
  news(query: SearchQuery): Promise<SearchResult[]>
  image?(query: SearchQuery): Promise<ImageSearchResult[]>
  buildUrl(action: SearchAction, query: SearchQuery): string
  extract(action: SearchAction, context: ExtractContext): Promise<SearchResult[]>
}
```

Dedicated endpoint flow:

```text
parse query
validate engine/action
try cache
run engine through resilience wrapper
build SearchEnvelope
finalize pagination/meta
write logs/statistics
return JSON
```

Mega flow:

```text
parse query + engines
validate engines
mode=fast:
  run engines concurrently, return first successful engine response
mode=any:
  run engines in order, return first successful response
mode=balanced:
  run engines concurrently until timeout
collect results and engine errors
dedupe normalized URLs when requested
build clusters when merge=true
return SearchEnvelope
```

## Electron Browser Runner

The runner is the replacement for OpenSERP's Go browser layer.

Responsibilities:

- create hidden Electron `BrowserWindow` or pooled webContents
- isolate by engine using partitions such as `persist:search-bing`
- set user agent, language, timeout, viewport
- load engine URL
- wait for one of:
  - result selector
  - no-results selector
  - captcha selector
  - timeout
- execute extractor script in page context
- optionally save artifacts
- close or return window to pool

Runner result:

```ts
interface BrowserRunResult {
  ok: boolean
  url: string
  finalUrl: string
  html?: string
  screenshotPath?: string
  results?: unknown[]
  error?: {
    code: 'timeout' | 'captcha' | 'no_results' | 'navigation_error' | 'extract_error'
    message: string
  }
  tookMs: number
}
```

## Browser View Mode

Add a view/debug mode so the user can see backend browser execution.

Purpose:

- observe how the hidden backend browser is loading search engines
- diagnose CAPTCHA, region blocks, timeouts, selectors, blank pages
- support future manual intervention if needed

Configuration:

```ts
searchConfig: {
  browserViewMode: 'hidden' | 'dock' | 'window'
  browserArtifacts: boolean
  browserHeadfulForDebug: boolean
}
```

Modes:

- `hidden`: default, no browser UI shown
- `dock`: Search page shows a live embedded backend browser panel for the active engine run
- `window`: open a separate debug BrowserWindow for search execution

Implementation:

```text
BrowserViewManager
  - owns currently visible debug run
  - attaches backend webContents to Search page view panel when dock mode is active
  - exposes run status over IPC
  - never allows arbitrary renderer URLs to control backend browser navigation
```

Renderer behavior:

- Search page includes a "Browser View" panel.
- Panel shows:
  - current engine
  - URL
  - loading state
  - status: waiting/results/captcha/timeout/error
  - screenshot fallback if live attachment is not possible
  - open devtools button only in development
- In hidden mode, only status and latest screenshot artifact are shown.

Security rules:

- renderer cannot pass arbitrary URL to BrowserRunner
- renderer passes only structured search query/options
- all URL construction lives in engine adapters
- Browser View must not expose cookies/tokens in logs

## Search UI

Add a Search page to the current Electron UI.

Required controls:

- query input
- action tabs: Web, News, Image
- mode selector: single engine or mega
- engine selector: Bing, Baidu, DuckDuckGo, Google, Yandex, Ecosia
- mega mode selector: fast, any, balanced
- dedupe and merge toggles
- limit input
- Browser View mode selector: Hidden, Dock, Window
- Search / AI Search tabs. AI Search reuses the same search controls, then calls `/v1/search/ai`. The backend performs traditional search first and then calls the selected Chat2API LLM provider/model through the existing provider adapters and load balancer.

Required output:

- result list with title, snippet, domain, engine, rank
- news fields when present: source, published time
- cluster panel for mega merge
- per-engine status panel
- request JSON/curl preview
- copy API URL button

Search provider management:

- Providers page should continue to manage enabled state.
- Providers page should expose search provider settings for language, region, timeout, cache TTL, proxy mode, supported actions, and Browser View status recording.
- Search page filters providers by `capabilities.includes('search')`.

## Randomized E2E Search Content

Real search e2e must not use only fixed queries. Use random query pools with a seed.

Rules:

- each test run chooses from a query pool
- log the seed and selected query
- allow `SEARCH_E2E_SEED` to reproduce a run
- use mixed English and Chinese terms
- avoid sensitive, illegal, adult, medical, or political terms
- prefer stable public topics

Query pools:

```ts
const WEB_QUERIES = [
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
  'Bing search API alternatives',
  'DuckDuckGo privacy search'
]

const NEWS_QUERIES = [
  'technology news',
  'AI industry news',
  'open source software news',
  'semiconductor news',
  'space technology news',
  '科技 新闻',
  '人工智能 新闻',
  '开源 软件 新闻',
  '芯片 新闻',
  '航天 科技 新闻'
]

const IMAGE_QUERIES = [
  'golang logo',
  'electron app icon',
  'typescript logo',
  'open source logo',
  '搜索 引擎 图标'
]
```

Harness helper:

```ts
pickSearchQuery(pool, seed, testName): string
```

The selected query must be written to:

```text
tests/artifacts/search/<run-id>/manifest.json
```

## Harness Plan

Concrete E2E pass/fail rules are defined in
[`docs/search-e2e-acceptance.md`](./search-e2e-acceptance.md). The rules there
are authoritative for browser-visible behavior, clicked UI paths, returned
search summaries, Browser View state, logs, stats, and artifact expectations.

### Parser Fixture Harness

Purpose: stable selector/parser coverage.

Input:

```text
tests/search/fixtures/<engine>/<action>.html
```

Output assertions:

- extract at least one result from known fixture
- title/url/snippet are non-empty
- rank starts at 1
- captcha fixture returns `captcha`
- no-results fixture returns empty result with `no_results`

Command:

```bash
npm run test:search:parser
```

### API Harness

Purpose: validate Koa route, API key, envelope, logs, stats.

Cases:

```http
GET /v1/search/bing/search?text=<random>&limit=5
GET /v1/search/baidu/search?text=<random>&limit=5
GET /v1/search/duckduckgo/search?text=<random>&limit=5
GET /v1/search/google/search?text=<random>&limit=5
GET /v1/search/mega/search?text=<random>&engines=bing,baidu,duckduckgo,google&mode=balanced&dedupe=true&merge=true
GET /v1/search/mega/news?text=<random>&engines=bing,baidu,google&mode=balanced
```

Assertions:

- endpoint returns JSON
- success envelope has `query`, `meta`, `results`, `pagination`
- engine failure is represented in `meta.engines_failed` and `meta.engine_errors`
- mega response includes `clusters` when `merge=true`
- API key enabled: no key returns 401, valid key succeeds

Command:

```bash
npm run e2e:search:api
```

### Real Browser Harness

Purpose: validate real Electron browser execution.

Command:

```bash
SEARCH_E2E_REAL=1 npm run e2e:search:real
```

Environment:

```text
SEARCH_E2E_SEED=<seed>
SEARCH_E2E_ENGINES=bing,baidu,duckduckgo,google
SEARCH_E2E_ACTIONS=search,news
SEARCH_E2E_STRICT=0
SEARCH_E2E_BROWSER_VIEW=hidden
SEARCH_E2E_ARTIFACTS=1
```

Artifacts per run:

```text
tests/artifacts/search/<run-id>/
  manifest.json
  bing-search.html
  bing-search.png
  bing-search-results.json
  baidu-search.html
  ...
```

Expected handling:

- Bing/Baidu/DuckDuckGo web should usually return results.
- Google CAPTCHA is a known external condition; return structured `captcha` error.
- A single failed engine must not fail mega search when at least one engine responds.

### UI Harness

Purpose: validate Search page behavior.

Cases:

- open Search page
- run single Bing web search with a random query
- run mega balanced web search with random query
- run news search with random query
- enable dock Browser View and verify status panel updates
- verify result list and per-engine status render

Command:

```bash
npm run e2e:search:ui
```

## Logging and Statistics

Request logs should include:

- method
- URL
- query text
- action
- engines
- mode
- status
- latency
- response preview
- provider/engine status

Avoid logging:

- cookies
- proxy credentials
- full HTML pages unless artifact mode is explicitly enabled

Stats should track:

- total search requests
- success/failure
- per-engine usage
- average latency
- cache hits/misses
- circuit breaker state

## Failure Modes

Use structured errors:

```text
EMPTY_QUERY
UNKNOWN_ENGINE
UNSUPPORTED_ACTION
NO_ENGINES
TIMEOUT
CAPTCHA
NO_RESULTS
NAVIGATION_ERROR
EXTRACT_ERROR
ENGINE_UNAVAILABLE
```

HTTP behavior:

- invalid request: 400
- unknown engine: 404
- all engines failed: 503
- partial mega failure: 200 with `meta.engine_errors`
- CAPTCHA: 503 for dedicated endpoint, partial error for mega

## Implementation Phases

### Phase 1: Skeleton and Bing Web

- add search core types
- add search route registration
- add BrowserRunner
- add Bing web URL builder and extractor
- expose `/v1/search/bing/search`
- add parser test and one real API e2e

Acceptance:

- Bing web search returns OpenSERP-like envelope
- Search route uses existing proxy API key middleware

### Phase 2: More Engines and Mega

- add Baidu, DuckDuckGo, Google web engines
- add mega balanced mode
- add dedupe and clusters
- add engine status and structured failures

Acceptance:

- `/v1/search/mega/search` works with all four engines
- partial failures are visible and non-fatal

### Phase 3: News

- add news URL builders and extractors
- expose dedicated and mega news endpoints
- add randomized news e2e

Acceptance:

- Bing/Baidu/Google news return structured results or structured engine errors

### Phase 4: UI and Browser View

- add Search page
- add Search sidebar item
- add single/mega search controls
- add Browser View panel with hidden/dock/window modes
- add UI e2e

Acceptance:

- user can run search from UI and see backend browser status

### Phase 5: Cache, Resilience, Harness Hardening

- add cache TTL
- add retry/circuit breaker
- add artifacts
- add stats endpoints
- add deterministic random query seed support

Acceptance:

- e2e produces reproducible artifact manifest
- repeated searches show cache behavior

## Explicit Non-Goals for V1

- do not inject local search results into `/v1/chat/completions`
- do not run OpenSERP Go service as a sidecar
- do not support arbitrary renderer-provided URLs
- do not guarantee Google success when CAPTCHA appears
- do not build local document/history indexing yet

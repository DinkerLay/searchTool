# Discovery Extension Plan

## Background

Chat2API upstream is still moving quickly. Provider models, auth flows, tool
calling, update flow, and management API behavior are all being refreshed in
core. The local search work should not keep spreading inside those same core
files, or every upstream merge will become a large conflict surface.

The target is to make discovery capabilities feel like a built-in product
feature, while structurally behaving like an extension layer that hangs off the
existing shell.

The discovery surface should unify three user-facing capabilities:

- `Search`: traditional search engine results.
- `AI Search`: multi-model concurrent web search through provider-native search.
- `Fetch`: fetch webpage content and convert it into LLM-friendly markdown/text.

## Goals

1. Keep future upstream merges cheap.
2. Keep discovery logic separate from chat proxy core logic.
3. Expose one coherent local-agent information workspace in the renderer.
4. Expose stable APIs for local agents:
   - search
   - ai-search
   - fetch
5. Support richer search controls, better model discovery, and explicit CAPTCHA
   handling.

## Non-Goals

- Do not fork or rewrite Chat2API provider core behavior.
- Do not move existing provider adapters into the extension layer.
- Do not make discovery a separate process in v1.
- Do not introduce another persistent server outside the existing local proxy.

## Design Principles

### 1. Extension, not fork

Only keep thin hook points in core:

- route registration
- page registration
- sidebar/navigation registration
- extension config persistence
- optional preload exposure

All discovery-specific logic should live under one extension namespace.

### 2. One workspace, three modes

The renderer should present a single `Discovery` page, not three unrelated
pages. The page contains three tabs:

- `Search`
- `AI Search`
- `Fetch`

These are separate capabilities, but they belong to one workflow:

```text
query -> search -> url -> fetch -> markdown -> feed model
query -> ai search -> cited url -> fetch -> markdown -> feed model
```

### 3. API namespace isolation

Do not keep expanding generic top-level routes in ways that are likely to
conflict with upstream later.

Preferred API namespace:

- `GET /v1/ext/search/...`
- `POST /v1/ext/ai-search`
- `POST /v1/ext/fetch`

The current `/v1/search/*` surface can stay as a compatibility layer during
migration, but the extension should treat `/v1/ext/*` as its durable API shape.

## Proposed File Layout

```text
src/extensions/discovery/
  main/
    routes/
      index.ts
      search.ts
      ai-search.ts
      fetch.ts
    services/
      search/
      ai-search/
      fetch/
    registry/
      discoveryRegistry.ts
  renderer/
    pages/
      Discovery.tsx
    tabs/
      SearchTab.tsx
      AiSearchTab.tsx
      FetchTab.tsx
    components/
      SourceList.tsx
      FetchPreview.tsx
      AiSearchResultCard.tsx
  shared/
    types.ts
```

### Core hook points

Only these files should know that the extension exists:

- `src/main/proxy/routes/index.ts`
- `src/renderer/src/App.tsx`
- `src/renderer/src/components/layout/Sidebar.tsx`
- `src/main/store/types.ts`
- `src/main/store/store.ts`
- `src/preload/index.ts` only if explicit IPC helpers are needed

That keeps future merges focused on a few entry points instead of the full
feature implementation.

## Renderer Plan

### Discovery page

Replace the current dedicated `Search.tsx` page with a `Discovery.tsx` page.

Top-level structure:

- shared input area:
  - query or URL input
  - submit button
  - random/demo button
- tabs:
  - `Search`
  - `AI Search`
  - `Fetch`
- shared right rail or bottom rail:
  - source list
  - fetched markdown preview
  - copy/export/send-to-LLM actions

### Search tab

Traditional engine-oriented controls only:

- action: `Web | News | Image`
- engine selection
- mega strategy
- limit
- dedupe
- merge
- language
- region
- freshness/date window
- site/file filters

### AI Search tab

Model-oriented controls only:

- query input
- model chips, not provider chips
- default selected models:
  - `deepseek-v4-pro-search`
  - `deepseek-v4-pro-think-search`
  - `Qwen3.6-Plus`
  - `Auto`
- result cards per model
- source list per model
- request/response timing
- error state per model

### Fetch tab

URL-oriented controls:

- URL input
- fetch mode: `readable | full`
- render mode: `auto | http | browser`
- output mode: `markdown | text | html`
- optional max length or truncation strategy
- preview pane with copy/export/send actions

## Main Process Plan

### Search service

Keep the current browser-backed traditional search implementation, but move it
behind extension routes and services.

### AI Search service

Do not use traditional search as a pre-step.

Instead:

1. Accept a list of models for one request.
2. Route each model through the existing model mapping and load balancer.
3. Force provider-native search behavior:
   - `web_search: true`
   - provider-specific search flags through current adapters
4. Run all selected models concurrently.
5. Return one structured result block per model.

### Fetch service

Fetch should be a first-class local-agent primitive.

Preferred pipeline:

1. HTTP fetch
2. content-type detection
3. readability extraction
4. fallback to browser render when needed
5. markdown conversion
6. structured metadata extraction

Output shape:

```json
{
  "url": "https://example.com",
  "final_url": "https://example.com/final",
  "title": "Example title",
  "published_at": "2026-06-15T09:30:00Z",
  "byline": "Author",
  "site_name": "Example",
  "excerpt": "Short summary",
  "markdown": "# Title ...",
  "text": "Plain text ...",
  "links": [],
  "content_type": "text/html",
  "fetch_method": "http"
}
```

## Open Issues To Fix Properly

### 1. Available model updates

Current issue:

- AI Search model options are still derived too casually from provider config or
  `/v1/models`, without a dedicated discovery model profile layer.

Planned fix:

- Introduce `DiscoveryModelProfile` in extension config.
- Primary live source remains `/v1/models`.
- Keep a curated default preset list for AI Search.
- When a preset model disappears from `/v1/models`, mark it unavailable in UI
  rather than silently dropping it.
- Persist user-selected model sets separately from provider definitions.

Suggested config shape:

```ts
interface DiscoveryConfig {
  aiSearch: {
    defaultModels: string[]
    savedModelSets: Array<{
      id: string
      name: string
      models: string[]
    }>
  }
}
```

### 2. CAPTCHA / human verification handling

Current issue:

- Traditional search engines may hit CAPTCHA or verification pages.
- Returning a raw error is not enough for a local agent workflow.

Planned fix:

- Detect CAPTCHA in browser-backed search and fetch flows.
- Expose a structured state:
  - `captcha_detected`
  - `engine`
  - `url`
  - `message`
- Renderer should offer an explicit `Open Verification Window` action.
- Verification should open a browser window or promoted BrowserView rather than
  silently failing in the background.
- After manual verification, allow retry from the same panel.

Important distinction:

- `Search` and `Fetch` can support manual human verification through Electron.
- `AI Search` depends on upstream provider behavior. If a provider itself
  requires verification, return a structured model-level failure and, where
  possible, link to that provider's login/verification page.

### 3. Parameters are too thin

Current issue:

- Search controls are still v1-level.
- AI Search lacks search-depth and answer-shape controls.
- Fetch lacks extraction/render controls.

Planned parameter expansion:

#### Search

- `lang`
- `region`
- `dateWindow`
- `safeSearch`
- `site`
- `filetype`
- `limit`
- `timeoutMs`
- `dedupe`
- `merge`
- `viewModeEnabled`

#### AI Search

- `models[]`
- `timeWindow`
- `searchContextSize`
- `reasoningEffort`
- `answerFormat`
- `maxSources`
- `language`
- `region`
- `includeRaw`
- `strictRecency`

#### Fetch

- `mode`
- `format`
- `render`
- `extractMainContent`
- `includeLinks`
- `includeImages`
- `maxChars`
- `waitUntil`
- `screenshot`

## Migration Plan

### Phase 1. Carve extension shell

- create `src/extensions/discovery`
- add extension route registration
- add `Discovery` page registration
- keep current `Search` page as implementation source during migration

### Phase 2. Split renderer into tabs

- move current traditional search UI into `SearchTab`
- keep AI Search as model-oriented tab
- add `FetchTab` shell

### Phase 3. Move services behind extension namespace

- wrap existing search code under extension service modules
- keep compatibility routes if needed

### Phase 4. Implement fetch

- HTTP fetch
- readability extraction
- markdown conversion
- browser fallback

### Phase 5. Add richer config and presets

- discovery config persistence
- AI model preset sets
- fetch defaults
- search defaults

### Phase 6. Add CAPTCHA interaction flow

- structured CAPTCHA status
- verification window action
- retry flow

## Acceptance Criteria

- Upstream merge conflicts for discovery changes are mostly limited to extension
  hook points.
- Renderer presents one `Discovery` page with `Search`, `AI Search`, and
  `Fetch` tabs.
- AI Search is model-driven, not provider-driven.
- Fetch can return markdown suitable for LLM input.
- CAPTCHA is surfaced as an actionable UI state, not just an opaque error.
- Discovery config persists user presets without modifying provider core data.

## Immediate Next Step

The next implementation step should be structural, not feature-rich:

1. create the `src/extensions/discovery` skeleton;
2. add a thin registration layer in route index, app route table, and sidebar;
3. move the current `Search.tsx` implementation behind `Discovery.tsx`;
4. keep behavior stable before adding `Fetch`.

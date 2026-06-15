# Discovery Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the current search feature into one merge-friendly Discovery workspace with `Search`, `AI Search`, and `Fetch`, while fixing model refresh, CAPTCHA interaction, and parameter completeness.

**Architecture:** Keep the existing Chat2API proxy, provider adapters, browser-backed search gateway, and renderer shell. Move discovery-specific behavior behind a thin extension layer under `src/extensions/discovery`, keep `/search` as the renderer route for now, and add `/v1/ext/*` as the durable API namespace with `/v1/search/*` kept as a compatibility surface during migration.

**Tech Stack:** Electron, React 18, TypeScript, Koa, existing `requestForwarder` and `loadBalancer`, existing browser-backed search gateway, `@mozilla/readability`, `jsdom`, `turndown`, Node test runner, current search E2E harness.

---

## Implementation Decisions Locked In

1. **Model refresh**
   - Runtime source of truth is `/v1/models`, not hardcoded provider chips.
   - Discovery keeps its own saved model sets and default presets.
   - If a saved preset disappears from `/v1/models`, the UI marks it unavailable instead of silently removing it.

2. **CAPTCHA / human verification**
   - Do **not** use a native system alert as the main UX.
   - Use an in-page verification dialog plus Browser View status and an explicit `Open Verification Window` action.
   - API callers receive a structured `captcha_required` response instead of a generic failure.

3. **Parameter surface**
   - `Search`, `AI Search`, and `Fetch` each get their own advanced parameter block.
   - The top input area stays compact; non-core parameters go into collapsible advanced controls.

4. **Route stability**
   - Renderer keeps `/search` in v1 for compatibility.
   - Backend adds `/v1/ext/search/*`, `/v1/ext/ai-search`, `/v1/ext/fetch`.
   - Existing `/v1/search/*` routes stay available until all E2E harnesses and docs move over.

### Task 1: Create Discovery shared contracts and model preset helpers

**Files:**
- Create: `src/extensions/discovery/shared/types.ts`
- Create: `src/extensions/discovery/shared/modelPresets.ts`
- Modify: `src/main/store/types.ts`
- Modify: `src/main/store/store.ts`
- Test: `tests/search/unit/discovery-model-presets.test.js`

- [ ] **Step 1: Write the failing unit test for model preset resolution**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  DEFAULT_DISCOVERY_AI_MODELS,
  resolveDiscoveryModelSelection,
} = require('../../../out-test/discovery/shared/modelPresets.cjs')

test('keeps available preset models selected', () => {
  const resolved = resolveDiscoveryModelSelection(
    ['deepseek-v4-pro-search', 'Qwen3.6-Plus', 'Auto'],
    DEFAULT_DISCOVERY_AI_MODELS
  )

  assert.deepEqual(resolved.selected, [
    'deepseek-v4-pro-search',
    'Qwen3.6-Plus',
    'Auto',
  ])
  assert.deepEqual(resolved.unavailable, [])
})

test('marks stale preset models unavailable instead of dropping them', () => {
  const resolved = resolveDiscoveryModelSelection(
    ['Auto'],
    ['deepseek-v4-pro-search', 'Auto']
  )

  assert.deepEqual(resolved.selected, ['Auto'])
  assert.deepEqual(resolved.unavailable, ['deepseek-v4-pro-search'])
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/discovery-model-presets.test.js`  
Expected: FAIL with module-not-found or missing export errors.

- [ ] **Step 3: Add shared types and preset helpers**

```ts
export type DiscoveryTab = 'search' | 'ai-search' | 'fetch'

export interface DiscoveryModelSelection {
  selected: string[]
  unavailable: string[]
}

export const DEFAULT_DISCOVERY_AI_MODELS = [
  'deepseek-v4-pro-search',
  'deepseek-v4-pro-think-search',
  'Qwen3.6-Plus',
  'Auto',
]

export function resolveDiscoveryModelSelection(
  availableModels: string[],
  requestedModels: string[]
): DiscoveryModelSelection {
  const available = new Set(availableModels)
  const selected = requestedModels.filter(model => available.has(model))
  const unavailable = requestedModels.filter(model => !available.has(model))
  return {
    selected: selected.length ? selected : availableModels.slice(0, 1),
    unavailable,
  }
}
```

- [ ] **Step 4: Persist discovery config separately from provider config**

```ts
export interface DiscoveryConfig {
  defaultAiModels: string[]
  savedModelSets: Array<{
    id: string
    name: string
    models: string[]
  }>
  defaultSearchParams: {
    lang?: string
    region?: string
    safeSearch?: 'off' | 'moderate' | 'strict'
    limit: number
  }
  defaultFetchParams: {
    mode: 'readable' | 'full'
    format: 'markdown' | 'text' | 'html'
    render: 'auto' | 'http' | 'browser'
  }
}
```

- [ ] **Step 5: Run the test again**

Run: `node --test tests/search/unit/discovery-model-presets.test.js`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/shared/types.ts src/extensions/discovery/shared/modelPresets.ts src/main/store/types.ts src/main/store/store.ts tests/search/unit/discovery-model-presets.test.js
git commit -m "feat: add discovery shared config and model preset helpers"
```

### Task 2: Register Discovery routes without breaking existing `/v1/search/*`

**Files:**
- Create: `src/extensions/discovery/main/routes/index.ts`
- Create: `src/extensions/discovery/main/routes/search.ts`
- Create: `src/extensions/discovery/main/routes/ai-search.ts`
- Create: `src/extensions/discovery/main/routes/fetch.ts`
- Modify: `src/main/proxy/routes/index.ts`
- Modify: `src/main/proxy/routes/search.ts`
- Test: `tests/search/unit/discovery-route-contract.test.js`

- [ ] **Step 1: Write the failing route contract test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { buildDiscoveryRouteList } = require('../../../out-test/discovery/main/routes/index.cjs')

test('registers extension routes and compatibility aliases', () => {
  const routes = buildDiscoveryRouteList()
  assert.ok(routes.includes('/v1/ext/search/:engine/:action'))
  assert.ok(routes.includes('/v1/ext/ai-search'))
  assert.ok(routes.includes('/v1/ext/fetch'))
  assert.ok(routes.includes('/v1/search/ai'))
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/discovery-route-contract.test.js`  
Expected: FAIL with missing route builder exports.

- [ ] **Step 3: Build extension routers around existing handlers**

```ts
export function buildDiscoveryRouteList(): string[] {
  return [
    '/v1/ext/search/:engine/:action',
    '/v1/ext/search/mega/:action',
    '/v1/ext/ai-search',
    '/v1/ext/fetch',
    '/v1/search/ai',
  ]
}
```

```ts
import searchRouter from './search'
import aiSearchRouter from './ai-search'
import fetchRouter from './fetch'

export default [searchRouter, aiSearchRouter, fetchRouter]
```

- [ ] **Step 4: Keep `/v1/search/*` alive as compatibility wrappers**

```ts
router.get('/ai', async (ctx) => {
  await handleLegacyAiSearch(ctx)
})

router.post('/ai', async (ctx) => {
  await handleLegacyAiSearch(ctx)
})
```

- [ ] **Step 5: Run the route contract test**

Run: `node --test tests/search/unit/discovery-route-contract.test.js`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/routes/index.ts src/extensions/discovery/main/routes/search.ts src/extensions/discovery/main/routes/ai-search.ts src/extensions/discovery/main/routes/fetch.ts src/main/proxy/routes/index.ts src/main/proxy/routes/search.ts tests/search/unit/discovery-route-contract.test.js
git commit -m "feat: register discovery extension routes"
```

### Task 3: Replace the current Search page with a Discovery workspace shell

**Files:**
- Create: `src/extensions/discovery/renderer/pages/Discovery.tsx`
- Create: `src/extensions/discovery/renderer/tabs/SearchTab.tsx`
- Create: `src/extensions/discovery/renderer/tabs/AiSearchTab.tsx`
- Create: `src/extensions/discovery/renderer/tabs/FetchTab.tsx`
- Create: `src/extensions/discovery/renderer/components/DiscoveryAdvancedPanel.tsx`
- Modify: `src/renderer/src/pages/Search.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/components/layout/Sidebar.tsx`
- Test: `tests/renderer/discovery-page.test.mjs`

- [ ] **Step 1: Write the failing renderer test**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import { Discovery } from '../../src/extensions/discovery/renderer/pages/Discovery'

test('renders Search, AI Search, and Fetch tabs in one workspace', () => {
  const html = renderToStaticMarkup(React.createElement(Discovery))
  assert.match(html, /Search/)
  assert.match(html, /AI Search/)
  assert.match(html, /Fetch/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/renderer/discovery-page.test.mjs`  
Expected: FAIL with missing Discovery page export.

- [ ] **Step 3: Add the new Discovery page and keep `/search` stable**

```tsx
export function Discovery() {
  return (
    <div className="space-y-6">
      <Tabs defaultValue="search">
        <TabsList>
          <TabsTrigger value="search">Search</TabsTrigger>
          <TabsTrigger value="ai-search">AI Search</TabsTrigger>
          <TabsTrigger value="fetch">Fetch</TabsTrigger>
        </TabsList>
        <TabsContent value="search"><SearchTab /></TabsContent>
        <TabsContent value="ai-search"><AiSearchTab /></TabsContent>
        <TabsContent value="fetch"><FetchTab /></TabsContent>
      </Tabs>
    </div>
  )
}
```

```tsx
export function Search() {
  return <Discovery />
}
```

- [ ] **Step 4: Keep navigation stable and rename only inside the page body**

```tsx
const Search = lazy(() => import('@/pages/Search').then(m => ({ default: m.Search })))
<Route path="/search" element={<Suspense fallback={<PageLoader />}><Search /></Suspense>} />
```

- [ ] **Step 5: Run the renderer test**

Run: `node --test tests/renderer/discovery-page.test.mjs`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/renderer/pages/Discovery.tsx src/extensions/discovery/renderer/tabs/SearchTab.tsx src/extensions/discovery/renderer/tabs/AiSearchTab.tsx src/extensions/discovery/renderer/tabs/FetchTab.tsx src/extensions/discovery/renderer/components/DiscoveryAdvancedPanel.tsx src/renderer/src/pages/Search.tsx src/renderer/src/App.tsx src/renderer/src/components/layout/Sidebar.tsx tests/renderer/discovery-page.test.mjs
git commit -m "feat: add discovery workspace shell"
```

### Task 4: Finish Search tab parameters and provider-backed defaults

**Files:**
- Create: `src/extensions/discovery/main/services/search/parseSearchParams.ts`
- Create: `src/extensions/discovery/renderer/components/SearchAdvancedFields.tsx`
- Modify: `src/extensions/discovery/main/routes/search.ts`
- Modify: `src/renderer/src/pages/Search.tsx`
- Test: `tests/search/unit/search-params.test.js`
- E2E: `tests/e2e/search_page_e2e.js`

- [ ] **Step 1: Write the failing parameter parser test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseSearchParams } = require('../../../out-test/discovery/main/services/search/parseSearchParams.cjs')

test('parses advanced search parameters', () => {
  const parsed = parseSearchParams({
    text: 'nvidia',
    lang: 'en-US',
    region: 'us',
    date: 'd1',
    site: 'nvidia.com',
    file: 'pdf',
    safeSearch: 'moderate',
    limit: '5',
    timeoutMs: '12000',
  })

  assert.equal(parsed.lang, 'en-US')
  assert.equal(parsed.region, 'us')
  assert.equal(parsed.date, 'd1')
  assert.equal(parsed.site, 'nvidia.com')
  assert.equal(parsed.file, 'pdf')
  assert.equal(parsed.limit, 5)
  assert.equal(parsed.timeoutMs, 12000)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/search-params.test.js`  
Expected: FAIL with missing parser export.

- [ ] **Step 3: Implement advanced parameter parsing and provider defaults**

```ts
export function parseSearchParams(source: Record<string, unknown>) {
  return {
    text: String(source.text || '').trim(),
    lang: source.lang ? String(source.lang) : undefined,
    region: source.region ? String(source.region) : undefined,
    date: source.date ? String(source.date) : undefined,
    site: source.site ? String(source.site) : undefined,
    file: source.file ? String(source.file) : undefined,
    safeSearch: source.safeSearch ? String(source.safeSearch) : 'moderate',
    limit: Math.min(Math.max(Number(source.limit || 10), 1), 100),
    timeoutMs: source.timeoutMs ? Math.max(Number(source.timeoutMs), 1000) : undefined,
  }
}
```

- [ ] **Step 4: Expose advanced fields in the Search tab**

```tsx
<SearchAdvancedFields
  lang={lang}
  region={region}
  dateWindow={dateWindow}
  site={site}
  fileType={fileType}
  safeSearch={safeSearch}
  timeoutMs={timeoutMs}
  onChange={setAdvancedParams}
/>
```

- [ ] **Step 5: Extend page E2E for advanced search**

Run: `SEARCH_PAGE_E2E_QUERY='NVIDIA earnings' SEARCH_PAGE_E2E_ENGINE=bing SEARCH_PAGE_E2E_ACTION=news node tests/e2e/search_page_e2e.js`  
Expected: PASS with at least one result or structured `captcha_required`.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/services/search/parseSearchParams.ts src/extensions/discovery/renderer/components/SearchAdvancedFields.tsx src/extensions/discovery/main/routes/search.ts src/renderer/src/pages/Search.tsx tests/search/unit/search-params.test.js tests/e2e/search_page_e2e.js
git commit -m "feat: add advanced discovery search parameters"
```

### Task 5: Add AI Search model refresh, presets, and request parameters

**Files:**
- Create: `src/extensions/discovery/main/services/ai-search/resolveAiSearchTargets.ts`
- Create: `src/extensions/discovery/renderer/components/AiSearchModelPicker.tsx`
- Modify: `src/main/proxy/routes/search.ts`
- Modify: `src/renderer/src/pages/Search.tsx`
- Test: `tests/search/unit/ai-search-targets.test.js`
- E2E: `tests/e2e/search_ai_e2e.js`

- [ ] **Step 1: Write the failing target resolution test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { resolveAiSearchTargets } = require('../../../out-test/discovery/main/services/ai-search/resolveAiSearchTargets.cjs')

test('uses explicit models and attaches web search parameters', () => {
  const targets = resolveAiSearchTargets({
    models: ['deepseek-v4-pro-search', 'Auto'],
    timeWindow: '24h',
    maxSources: 6,
    language: 'en',
  })

  assert.deepEqual(targets.map(item => item.model), ['deepseek-v4-pro-search', 'Auto'])
  assert.equal(targets[0].request.web_search, true)
  assert.equal(targets[0].request.max_sources, 6)
  assert.equal(targets[0].request.language, 'en')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/ai-search-targets.test.js`  
Expected: FAIL with missing target resolver.

- [ ] **Step 3: Implement model-driven AI Search targets**

```ts
export function resolveAiSearchTargets(input: {
  models: string[]
  timeWindow?: string
  maxSources?: number
  language?: string
  region?: string
  reasoningEffort?: string
}) {
  return input.models.map(model => ({
    model,
    request: {
      web_search: true,
      time_window: input.timeWindow,
      max_sources: input.maxSources,
      language: input.language,
      region: input.region,
      reasoning_effort: input.reasoningEffort,
    },
  }))
}
```

- [ ] **Step 4: Add a `Refresh models` control and unavailable badges**

```tsx
<Button variant="outline" onClick={refreshModels}>Refresh models</Button>
{unavailableModels.map(model => (
  <Badge key={model} variant="outline">{model} unavailable</Badge>
))}
```

- [ ] **Step 5: Extend AI Search E2E**

Run: `SEARCH_AI_E2E_QUERY='nvidia news in last 24 hours' node tests/e2e/search_ai_e2e.js`  
Expected: PASS with one response block per selected model, each containing either `answer` or structured provider error.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/services/ai-search/resolveAiSearchTargets.ts src/extensions/discovery/renderer/components/AiSearchModelPicker.tsx src/main/proxy/routes/search.ts src/renderer/src/pages/Search.tsx tests/search/unit/ai-search-targets.test.js tests/e2e/search_ai_e2e.js
git commit -m "feat: improve ai search model refresh and parameters"
```

### Task 6: Add CAPTCHA-aware UX and machine-readable error envelopes

**Files:**
- Create: `src/extensions/discovery/shared/captcha.ts`
- Create: `src/extensions/discovery/renderer/components/CaptchaDialog.tsx`
- Modify: `src/extensions/discovery/main/routes/search.ts`
- Modify: `src/extensions/discovery/main/routes/fetch.ts`
- Modify: `src/renderer/src/pages/Search.tsx`
- Test: `tests/search/unit/captcha-envelope.test.js`
- E2E: `tests/e2e/search_ui_e2e.js`

- [ ] **Step 1: Write the failing CAPTCHA envelope test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { buildCaptchaEnvelope } = require('../../../out-test/discovery/shared/captcha.cjs')

test('builds machine-readable captcha envelope', () => {
  const envelope = buildCaptchaEnvelope({
    engine: 'google',
    action: 'search',
    verifyUrl: 'https://www.google.com/sorry/index',
    message: 'Human verification required',
  })

  assert.equal(envelope.reason, 'captcha_required')
  assert.equal(envelope.engine, 'google')
  assert.equal(envelope.verify_url, 'https://www.google.com/sorry/index')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/captcha-envelope.test.js`  
Expected: FAIL with missing helper.

- [ ] **Step 3: Return structured CAPTCHA payloads from Search and Fetch**

```ts
export function buildCaptchaEnvelope(input: {
  engine: string
  action: string
  verifyUrl?: string
  message?: string
}) {
  return {
    ok: false,
    reason: 'captcha_required',
    engine: input.engine,
    action: input.action,
    verify_url: input.verifyUrl,
    message: input.message || 'Human verification required',
  }
}
```

- [ ] **Step 4: Use an in-page dialog, not an OS modal**

```tsx
<CaptchaDialog
  open={captchaState.open}
  engine={captchaState.engine}
  verifyUrl={captchaState.verifyUrl}
  onOpenVerificationWindow={openVerificationWindow}
  onClose={() => setCaptchaState({ open: false })}
/>
```

- [ ] **Step 5: Extend UI E2E for CAPTCHA envelopes**

Run: `node tests/e2e/search_ui_e2e.js`  
Expected: PASS, accepting either normal results or a rendered CAPTCHA dialog with `Open Verification Window`.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/shared/captcha.ts src/extensions/discovery/renderer/components/CaptchaDialog.tsx src/extensions/discovery/main/routes/search.ts src/extensions/discovery/main/routes/fetch.ts src/renderer/src/pages/Search.tsx tests/search/unit/captcha-envelope.test.js tests/e2e/search_ui_e2e.js
git commit -m "feat: add captcha-aware discovery flows"
```

### Task 7: Implement Fetch service and markdown conversion

**Files:**
- Create: `src/extensions/discovery/main/services/fetch/fetchPage.ts`
- Create: `src/extensions/discovery/main/services/fetch/extractReadableContent.ts`
- Create: `src/extensions/discovery/main/services/fetch/convertToMarkdown.ts`
- Modify: `src/extensions/discovery/main/routes/fetch.ts`
- Modify: `src/extensions/discovery/renderer/tabs/FetchTab.tsx`
- Modify: `package.json`
- Test: `tests/search/unit/fetch-markdown.test.js`
- E2E: `tests/e2e/search_page_e2e.js`

- [ ] **Step 1: Write the failing fetch extraction test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { extractReadableContent } = require('../../../out-test/discovery/main/services/fetch/extractReadableContent.cjs')

test('extracts main article text and title from html', () => {
  const result = extractReadableContent(`
    <html><body><article><h1>Hello</h1><p>World</p></article></body></html>
  `, 'https://example.com/post')

  assert.equal(result.title, 'Hello')
  assert.match(result.text, /World/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/search/unit/fetch-markdown.test.js`  
Expected: FAIL with missing extraction helper.

- [ ] **Step 3: Add dependencies and extraction pipeline**

```json
{
  "dependencies": {
    "@mozilla/readability": "^0.5.0",
    "jsdom": "^25.0.0",
    "turndown": "^7.2.0"
  }
}
```

```ts
export async function fetchPage(input: FetchRequest) {
  const response = await fetch(input.url, { redirect: 'follow' })
  const html = await response.text()
  const readable = extractReadableContent(html, input.url)
  return convertToMarkdown(readable)
}
```

- [ ] **Step 4: Add browser fallback for JS-heavy pages**

```ts
if (!readable.text || readable.text.length < 200 || input.render === 'browser') {
  return fetchViaBrowserView(input)
}
```

- [ ] **Step 5: Extend page E2E to fetch from a result URL**

Run: `SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_QUERY='https://www.electronjs.org/docs/latest/api/browser-window' node tests/e2e/search_page_e2e.js`  
Expected: PASS with non-empty markdown preview and title.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/services/fetch/fetchPage.ts src/extensions/discovery/main/services/fetch/extractReadableContent.ts src/extensions/discovery/main/services/fetch/convertToMarkdown.ts src/extensions/discovery/main/routes/fetch.ts src/extensions/discovery/renderer/tabs/FetchTab.tsx package.json tests/search/unit/fetch-markdown.test.js tests/e2e/search_page_e2e.js
git commit -m "feat: add fetch and markdown conversion flow"
```

### Task 8: Finalize documentation and full Discovery E2E coverage

**Files:**
- Modify: `docs/discovery-extension-plan.md`
- Modify: `docs/search-e2e-acceptance.md`
- Modify: `tests/e2e/search_dev_e2e.js`
- Modify: `tests/e2e/search_page_driver.js`
- Modify: `tests/e2e/search_page_e2e.js`

- [ ] **Step 1: Update acceptance docs for the Discovery surface**

```md
- Search tab must support `search`, `news`, and `image`.
- AI Search must select models, not providers.
- Fetch must return markdown, text, and metadata.
- CAPTCHA must surface a structured envelope and a verification action.
```

- [ ] **Step 2: Extend dev E2E to cover all three tabs**

```js
const modes = ['search', 'ai', 'fetch']
for (const mode of modes) {
  await runPageScenario(mode)
}
```

- [ ] **Step 3: Run the focused validation commands**

Run:

```bash
npm run build
node --test tests/search/unit/*.test.js
npm run e2e:search:ui
npm run e2e:search:ai
npm run e2e:search:page
SEARCH_PAGE_E2E_MODE=fetch node tests/e2e/search_page_e2e.js
```

Expected:
- build passes
- unit tests pass
- Search tab returns results or structured CAPTCHA
- AI Search returns one block per selected model
- Fetch returns markdown preview with title and content

- [ ] **Step 4: Commit**

```bash
git add docs/discovery-extension-plan.md docs/search-e2e-acceptance.md tests/e2e/search_dev_e2e.js tests/e2e/search_page_driver.js tests/e2e/search_page_e2e.js
git commit -m "test: expand discovery e2e coverage"
```

## Acceptance Matrix

### Renderer acceptance

| Surface | Scenario | User action | Pass condition | Evidence |
|---|---|---|---|---|
| Discovery shell | Unified workspace renders | Open `/search` | `Search`, `AI Search`, `Fetch` tabs are visible in one page | `tests/renderer/discovery-page.test.mjs` |
| Search tab | Web search | Enter query, choose `Web`, submit | Results list renders at least one usable result or structured `captcha_required` state | `npm run e2e:search:page` |
| Search tab | News search | Enter query, choose `News`, submit | News-like result items render with title and source metadata, or structured `captcha_required` | `SEARCH_PAGE_E2E_ACTION=news node tests/e2e/search_page_e2e.js` |
| Search tab | Image search | Enter query, choose `Image`, submit | Image result cards or links render, or structured `captcha_required` | `SEARCH_PAGE_E2E_ACTION=image node tests/e2e/search_page_e2e.js` |
| Search tab | Advanced parameters | Expand advanced controls and set `lang/region/date/site/file/timeoutMs` | Request URL or request payload includes the selected parameters and results still render | `tests/search/unit/search-params.test.js` plus page E2E |
| AI Search tab | Multi-model search | Enter query, keep multiple models selected, submit | One result card per selected model with `answer` or structured provider failure | `npm run e2e:search:ai` |
| AI Search tab | Model refresh | Click `Refresh models` | UI reloads `/v1/models`, keeps available selected models, marks stale presets as unavailable | `tests/search/unit/discovery-model-presets.test.js` |
| AI Search tab | Search parameters | Set `timeWindow/maxSources/language/region/reasoningEffort`, submit | Provider request includes `web_search: true` plus selected parameters | `tests/search/unit/ai-search-targets.test.js` |
| Fetch tab | Direct URL fetch | Paste URL and submit | Title, final URL, markdown preview, and extracted text render | `SEARCH_PAGE_E2E_MODE=fetch node tests/e2e/search_page_e2e.js` |
| Fetch tab | Browser fallback | Force `render=browser` on a JS-heavy page | Fetch completes through browser path and returns markdown/text | fetch page E2E plus logs |
| CAPTCHA dialog | Human verification path | Search or fetch triggers CAPTCHA | In-page dialog renders `Open Verification Window`; Browser View status is visible | `npm run e2e:search:ui` |

### API acceptance

| API | Scenario | Pass condition | Evidence |
|---|---|---|---|
| `/v1/ext/search/:engine/:action` | Engine search | Returns result envelope or structured `captcha_required` | route/unit tests plus page E2E |
| `/v1/ext/search/mega/:action` | Aggregated search | Returns merged search envelope with engine metadata | dev E2E |
| `/v1/ext/ai-search` | Multi-model AI search | Returns one structured response block per model | `npm run e2e:search:ai` |
| `/v1/ext/fetch` | Fetch page | Returns metadata plus `markdown` or `text` | fetch page E2E |
| `/v1/search/*` | Compatibility layer | Existing search clients continue to work during migration | route contract test plus existing search E2E |
| `/v1/models` | Runtime model source | Discovery consumes the live list successfully | model refresh unit tests plus renderer checks |

### Logging and observability acceptance

| Area | Pass condition | Evidence |
|---|---|---|
| Search logs | Search requests appear in request logs with query, route, latency, and status | `docs/search-e2e-acceptance.md` verification plus log inspection |
| CAPTCHA logs | CAPTCHA responses include engine/action metadata and verification URL when available | `tests/search/unit/captcha-envelope.test.js` |
| Fetch logs | Fetch method shows `http` or `browser`, final URL is recorded | fetch page E2E plus request log check |
| Browser View | Browser View status reflects active engine/action/fetch state during verification or browser fallback | `GET /v1/search/browser-view/status` in UI E2E |

### Release gate

The Discovery work is not complete until all of the following are true:

1. `npm run build` passes.
2. `node --test tests/search/unit/*.test.js` passes.
3. `npm run e2e:search:ui` passes.
4. `npm run e2e:search:ai` passes.
5. `npm run e2e:search:page` passes for `search`, `news`, and `image`.
6. `SEARCH_PAGE_E2E_MODE=fetch node tests/e2e/search_page_e2e.js` passes.
7. At least one exercised scenario demonstrates structured `captcha_required` handling or confirms that no CAPTCHA was encountered during the run.
8. `/v1/ext/*` routes work and `/v1/search/*` compatibility routes still work.

## Self-Review

- **Spec coverage:** The plan covers the unified Discovery workspace, extension-style route isolation, model refresh behavior, CAPTCHA interaction, richer Search and AI Search parameters, and Fetch markdown conversion.
- **Placeholder scan:** No `TODO` or `TBD` placeholders remain. Every task has explicit files, commands, and expected outputs.
- **Type consistency:** This plan uses `DiscoveryConfig`, `DiscoveryTab`, model-driven AI Search targets, structured CAPTCHA envelopes, and `/v1/ext/*` routes consistently across tasks.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-15-discovery-extension.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**

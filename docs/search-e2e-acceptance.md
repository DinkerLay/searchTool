# Discovery E2E Acceptance Spec

This document defines what counts as a passing end-to-end test for the
Discovery surface mounted at `/search`.

Discovery is one workspace with three capabilities:

- `Search`: traditional engine-backed search
- `AI Search`: multi-model provider-native web search
- `Fetch`: webpage fetch plus markdown/text extraction

An E2E is not valid if it only checks `/health`, uses fixtures instead of the
real app, or runs against a fake secondary service by default.

## Required Test Entry Points

| Command | Purpose | Must start app | Must use real network/provider behavior |
| --- | --- | --- | --- |
| `npm run test:search:parser` | Deterministic parser and normalizer coverage | No | No |
| `npm run e2e:search:api` | Verify an already running real proxy API | No | Yes |
| `npm run e2e:search:dev` | Required real app E2E for core engine-backed search flows | Yes | Yes |
| `npm run e2e:search:dev:news` | Real app E2E for engine-backed news search | Yes | Yes |
| `npm run e2e:search:dev:all` | Broader real app E2E across advertised engines/actions | Yes | Yes |
| `npm run e2e:search:ai` | Real AI Search E2E using selected models and provider-native search | Yes | Yes |
| `npm run e2e:search:page` | Real Discovery page E2E for Search tab | Yes | Yes |
| `npm run e2e:search:page:ai` | Real Discovery page E2E for AI Search tab | Yes | Yes |
| `SEARCH_PAGE_E2E_MODE=fetch node tests/e2e/search_page_e2e.js` | Real Discovery page E2E for Fetch tab | Yes | Yes |
| `npm run e2e:search:ui` | Discovery page route and UI smoke check | No | No |

The default real app E2E base is the configured Chat2API proxy address. The
default local development value remains:

```text
http://127.0.0.1:8080
```

If the user changes the proxy port in the app, the harness must honor that
configured port rather than inventing another hidden default.

## Passing Definition

A full Discovery E2E pass means all of these conditions are true:

1. The harness starts `npm run dev` itself for app-start scenarios.
2. The app starts the normal Chat2API proxy on the configured host and port.
3. `/health` reports the proxy as running.
4. The Discovery route is reachable at `http://127.0.0.1:5173/#/search`.
5. The renderer shows one workspace with `Search`, `AI Search`, and `Fetch` tabs.
6. Search requests go through the real local proxy and return either usable
   results or structured `captcha_required` envelopes.
7. AI Search requests go through selected models, not provider chips, and each
   selected model returns either an answer block or a structured provider error.
8. Fetch requests return structured metadata plus extracted `markdown` or
   `text`, or a structured `captcha_required` envelope when blocked.
9. Browser View state is observable during engine-backed search and browser
   fallback or verification flows.
10. Request logs and statistics record Discovery requests.
11. The harness prints a compact summary to stdout.
12. The harness shuts down any spawned dev process.
13. New `/v1/ext/*` routes work.
14. Existing `/v1/search/*` compatibility routes still work during migration.

## Browser UI Flow

When validating the renderer page manually or with browser automation, the flow
must use the real app, not a static fixture.

Start:

```bash
npm run dev
```

Open:

```text
http://127.0.0.1:5173/#/search
```

Expected visible UI:

- A Search navigation item is visible in the sidebar.
- The `/search` route renders one Discovery workspace.
- The page exposes three tabs: `Search`, `AI Search`, `Fetch`.
- `Search` exposes:
  - query input
  - action choices: `Web`, `News`, `Image`
  - provider choices: `Mega` and individual engines
  - engine toggles for enabled engines
  - advanced controls for search parameters
- `AI Search` exposes:
  - query input
  - multi-select model chips or selectors
  - model refresh control
  - unavailable model markers when saved presets no longer exist
  - advanced controls for AI-search-specific parameters
- `Fetch` exposes:
  - URL input
  - fetch mode selector
  - render mode selector
  - output format selector
  - preview pane for extracted content
- Browser View status is visible when relevant, including mode, engine or
  fetch state, URL, proxy mode, resolved proxy, and current status.

### Required UI actions

1. Type or randomize a search query.
2. On `Search`, select `Web` and submit a mega search.
3. Run a second search on `News`.
4. Run a third search on a single engine.
5. Expand advanced search controls and change at least one advanced parameter,
   such as `lang`, `region`, `date`, `site`, `file`, or `timeoutMs`.
6. Switch to `AI Search`.
7. Keep multiple models selected, submit the same query, and wait for per-model
   cards to render.
8. Trigger model refresh and verify that available models stay selected while
   stale presets are visibly marked unavailable.
9. Switch to `Fetch`.
10. Submit a real URL and verify metadata and markdown or text preview.
11. If CAPTCHA appears in Search or Fetch, verify that an in-page dialog or
    structured state exposes `Open Verification Window`.

### Expected visible result

- Search result cards render titles, URLs, snippets, engine names, and ranks.
- Mega search renders merged clusters when merge mode is enabled.
- Per-engine status is visible for success, failure, and CAPTCHA states.
- AI Search renders one card per selected model with:
  - model identity
  - answer text or structured error
  - timing or status information
- Fetch renders:
  - title
  - final URL
  - content type or method
  - markdown or text preview
- Browser View status changes from idle to active during browser-backed work and
  settles into a structured end state.

## API Flow

The API E2E must use the Chat2API proxy base URL configured by the app.

### Required extension route calls

```http
GET /v1/ext/search/bing/search?text=<random>&limit=3
GET /v1/ext/search/mega/search?text=<random>&engines=bing,baidu,duckduckgo&mode=balanced&dedupe=true&merge=true&limit=3
GET /v1/ext/search/mega/news?text=<random>&engines=bing,baidu,google&mode=balanced&dedupe=true&merge=true&limit=3
POST /v1/ext/ai-search
POST /v1/ext/fetch
```

### Required compatibility route calls

```http
GET /v1/search/bing/search?text=<random>&limit=3
GET /v1/search/mega/search?text=<random>&engines=bing,baidu,duckduckgo&mode=balanced&dedupe=true&merge=true&limit=3
POST /v1/search/ai
GET /v1/search/browser-view/status
GET /v1/search/stats
GET /v1/search/logs/recent?limit=20
```

### Required summary output

Every E2E run must print a compact summary that covers the exercised mode. A
representative summary shape is:

```json
{
  "seed": "string",
  "base": "http://127.0.0.1:8080",
  "mode": "search",
  "query": "random query",
  "searchResults": [
    {
      "engine": "bing",
      "action": "search",
      "status": 200,
      "count": 3,
      "top": {
        "title": "string",
        "url": "https://example.com"
      }
    }
  ],
  "aiResults": [
    {
      "model": "deepseek-v4-pro-search",
      "ok": true
    }
  ],
  "fetchResult": {
    "status": 200,
    "title": "Example title",
    "markdownLength": 1200
  },
  "browserView": {
    "mode": "hidden",
    "status": "idle",
    "proxyMode": "system",
    "resolvedProxy": "DIRECT"
  }
}
```

The exact query may be random, but it must be reproducible through
`SEARCH_E2E_SEED`.

## Response Assertions

### Successful Search response

- HTTP status is `200`, or the route returns a structured `captcha_required`
  envelope.
- `query.text` equals the submitted query.
- `results` is an array when successful.
- Every usable result includes `title`, `url`, `snippet`, `engine`, and `rank`.
- Mega responses include cluster data when merge mode is enabled.
- Engine-level failures appear in structured metadata.

### Successful AI Search response

- HTTP status is `200`.
- The request is model-driven, not provider-picker-driven.
- The response contains one block per selected model.
- Each block contains either:
  - an answer payload, or
  - a structured provider error payload
- The request path preserves `web_search: true` behavior for the target model.

### Successful Fetch response

- HTTP status is `200`, or the route returns a structured `captcha_required`
  envelope.
- The response includes:
  - `url`
  - `final_url`
  - `title`
  - `content_type`
  - `fetch_method`
  - `markdown` or `text`
- Browser fallback is observable when `render=browser` is requested or needed.

### CAPTCHA response

A CAPTCHA or human verification response is considered acceptable only if it is
structured. The payload must include:

- `reason: "captcha_required"`
- route or action context
- engine when applicable
- verification URL when available
- human-readable message

A plain timeout, empty body, or generic `Failed to fetch` is not an acceptable
CAPTCHA outcome.

## Browser View Assertions

Browser View is part of the acceptance criteria because Search and Fetch may
depend on Electron browser execution.

`GET /v1/search/browser-view/status` must return a structured object containing:

- `mode`
- `active`
- `engine` or equivalent source context when available
- `action`
- `url`
- `status`
- `message`
- `proxyMode`
- `resolvedProxy`

During a real search or browser fallback run, the status must show at least one
active browser navigation. The final state can be idle, extracted, failed,
timed out, or verification-pending, but it must remain structured and
queryable.

## Log and Stats Assertions

Discovery requests must be written into the same request log and statistics
system used by the Chat2API proxy.

### Required log fields

- method
- URL path
- query text or URL input
- action
- engine or engine list when applicable
- selected models for AI Search when applicable
- HTTP status
- latency
- result count or extracted content size
- error reason when failed

### Sensitive data restrictions

Logs must not include:

- cookies
- proxy credentials
- provider credentials
- full raw HTML unless artifact mode is explicitly enabled

### Required stats behavior

Stats must record:

- total Discovery requests
- successful Discovery requests
- failed Discovery requests
- per-engine usage for Search
- per-model usage for AI Search when feasible
- average latency
- cache hit or miss behavior when cache is enabled

The E2E harness must call the search stats endpoint after search requests and
assert that the total request count increased.

## Artifact Assertions

When artifact mode is enabled:

```bash
SEARCH_E2E_ARTIFACTS=1 npm run e2e:search:dev
```

The run should write artifacts under:

```text
tests/artifacts/search/<run-id>/
```

Expected files depend on the exercised flow and may include:

- `manifest.json`
- `<engine>-<action>.html`
- `<engine>-<action>.png`
- `<engine>-<action>-results.json`
- `fetch-result.json`
- `ai-search-result.json`

Artifacts are for debugging only. They must not be required for a normal pass
unless `SEARCH_E2E_ARTIFACTS=1` is set.

## Minimum Merge Gate

Before merging Discovery work, run:

```bash
npm run build
npm run test:search:parser
npm run e2e:search:ui
npm run e2e:search:page
npm run e2e:search:ai
SEARCH_PAGE_E2E_MODE=fetch node tests/e2e/search_page_e2e.js
```

Before claiming broad engine-backed coverage, run:

```bash
npm run e2e:search:dev
npm run e2e:search:dev:news
npm run e2e:search:dev:all
```

The final report must include:

- commands run
- seed used
- queries or URLs used
- engines tested
- selected AI Search models
- top result title or URL per successful search engine
- AI Search per-model status
- Fetch title, final URL, and extraction method
- Browser View final status
- log and stats assertion result
- confirmation that `/v1/ext/*` routes and `/v1/search/*` compatibility routes
  both passed

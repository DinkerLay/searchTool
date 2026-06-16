# Discovery Search E2E Acceptance

This document defines the release gate for the Discovery workspace at
`/#/search`. The page is one surface with three modes:

- `Search`: engine-backed web/news/image search
- `AI Search`: provider-native model web search
- `Fetch`: intelligent page acquisition, browser fallback, and extraction

The goal of the E2E suite is to validate the real app and real proxy routes.
Smoke checks alone do not count as acceptance.

## Stable Entry Points

These commands are the supported command contract. Existing scripts must keep
their current entrypoints, especially `tests/e2e/search_page_e2e.js`.

| Command | Surface | Starts app | Notes |
| --- | --- | --- | --- |
| `npm run test:search:parser` | Parser/normalizer unit coverage | No | Deterministic only |
| `npm run e2e:search:api` | Real proxy Search + Fetch API checks | No | Uses `tests/e2e/search_api_e2e.js` |
| `npm run e2e:search:dev` | Real app Search workflow | Yes | Search engine coverage |
| `npm run e2e:search:dev:news` | Real app Search news workflow | Yes | News routing coverage |
| `npm run e2e:search:dev:all` | Broader Search engine matrix | Yes | Real network only |
| `npm run e2e:search:ai` | Real app AI Search API workflow | Yes | Provider/model coverage |
| `npm run e2e:search:page` | Discovery page Search tab | Yes | Stable wrapper: `tests/e2e/search_page_e2e.js` |
| `npm run e2e:search:page:ai` | Discovery page AI Search tab | Yes | Stable wrapper: `tests/e2e/search_page_e2e.js` |
| `npm run e2e:search:page:fetch` | Discovery page Fetch tab | Yes | Stable wrapper: `tests/e2e/search_page_e2e.js` |
| `npm run e2e:search:ui` | Route/UI smoke only | No | Not sufficient for release |

Default local proxy base:

```text
http://127.0.0.1:8080
```

Default renderer route:

```text
http://127.0.0.1:5173/#/search
```

If the app is configured for another proxy host or port, the harness must use
that configured address instead of inventing a second hidden default.

## Global Pass Criteria

A Discovery E2E pass requires all of the following:

1. The real renderer route loads at `/#/search`.
2. The page shows three tabs: `Search`, `AI Search`, `Fetch`.
3. The proxy reports healthy status at `/health`.
4. Search and Fetch requests use the real Chat2API proxy.
5. Browser View state is observable for browser-backed Search and Fetch work.
6. Every exercised route returns either:
   - a successful structured payload, or
   - a structured verification/captcha envelope.
7. The harness prints a compact JSON summary.
8. Any spawned dev process is terminated when the run ends.

Fail the run for any of these conditions:

- renderer never loads
- proxy never becomes healthy
- route returns HTML, empty body, or unstructured string error
- page only proves tab switching but never executes a real request
- Fetch returns content but omits the planned metadata/quality contract
- verification flow opens an external browser instead of the app bridge

## Search Acceptance

### Required UI

The Discovery `Search` tab must visibly expose:

- query input
- `Web`, `News`, and `Image` actions
- provider mode toggle for mega vs single-engine behavior
- engine selectors for enabled engines
- advanced controls such as language, region, date window, site filter, file
  type, and timeout
- Browser View status card

### Required Interaction

The page E2E or manual validation must:

1. run one `Web` query
2. run one `News` query
3. run one single-engine query
4. modify at least one advanced parameter before one of the runs

### Response Pass Criteria

A Search request passes when one of these is true:

1. Success path:
   - HTTP status is `200`
   - `query.text` matches the submitted query
   - `results` is a non-empty array
   - each usable result includes `title`, `url`, `snippet`, `engine`, and `rank`
   - mega responses expose `clusters` when merge mode is enabled
2. Structured captcha path:
   - the route returns a structured captcha/error envelope
   - the envelope clearly identifies captcha/verification instead of timing out or
     surfacing a generic `Failed to fetch`

### Browser View Pass Criteria

For browser-backed Search work, the page must show:

- `Mode`
- `Status`
- `Engine`
- `Action`
- `Proxy mode`
- resolved proxy when available
- current URL when available

The page harness treats `Status: done` plus the selected engine name as the
Search completion signal.

## AI Search Acceptance

### Required UI

The `AI Search` tab must visibly expose:

- query input
- multi-model selection
- model refresh control
- unavailable/stale preset indicators when saved models no longer exist
- AI-search-specific advanced parameters

### Required Interaction

The page or API harness must:

1. keep at least one model selected
2. submit a real AI Search request
3. confirm that the model selection survives a refresh when the models still
   exist

### Response Pass Criteria

An AI Search request passes when:

- HTTP status is `200`
- the request is model-driven rather than provider-chip-driven
- the response contains one block per selected model, or one normalized
  `responses` entry when the backend collapses to one model
- each model block contains either:
  - answer text, or
  - a structured provider error
- provider-native web search mode remains enabled for the selected model

The release gate for AI Search is primarily `npm run e2e:search:ai` plus
`npm run e2e:search:page:ai`. `tests/e2e/search_api_e2e.js` stays focused on
Search and Fetch routes.

## Fetch Acceptance

Fetch is the strictest part of the Discovery release gate. A pass requires both
structured response fields and matching UI observability.

### Required UI

The `Fetch` tab must visibly expose:

- URL input
- `Mode`, `Format`, and `Render` selectors
- `Max chars` and `Timeout` inputs
- `Include links` and `Include images` checkboxes
- Fetch Browser View status card
- extracted result panel or structured verification banner

### Required Page Interaction

The page E2E must:

1. switch to the `Fetch` tab
2. configure fetch parameters from env when provided
3. submit a real URL
4. wait for either:
   - a structured fetch result, or
   - a structured verification/captcha state
5. capture both:
   - rendered UI state
   - the structured `/v1/ext/fetch` payload observed by the page

### Successful Fetch Pass Criteria

For a successful fetch result, these response fields are required:

- `ok: true`
- `url`
- `final_url`
- `title`
- `content_type`
- `fetch_method`
- one content body: `markdown`, `text`, or `html`

These fields are conditional but count as required when the backend returns
them:

- `site_name`
- `publisher`
- `original_source_url`
- `published_at`
- `byline`
- `excerpt`
- `links`
- `actions_taken`
- `quality.score`
- `quality.signals`

The page passes only if the UI makes the result visible:

- method row is visible when `fetch_method` is returned
- content-type row is visible when `content_type` is returned
- original-source block is visible when `original_source_url` is returned
- actions-taken block is visible when `actions_taken` is non-empty
- quality block is visible when `quality` is returned
- preview `<pre>` is visible and non-empty

### Browser Fallback Pass Criteria

For browser-escalated fetch cases such as the MSN regression URL, a passing
result includes:

- `fetch_method: "browser"` when browser fallback is expected
- `actions_taken` containing `fallback:browser`
- `publisher`
- `original_source_url`
- preview content longer than the configured minimum
- `quality.score` meeting the configured minimum when the harness asks for it

### Verification / CAPTCHA Pass Criteria

A Fetch verification result passes only when the response is structured. The
acceptable body must include:

- `reason: "captcha_required"`
- `engine: "fetch"`
- `action: "read"`
- `message`
- `verify_url`
- `verify_partition`
- `verify_proxy_mode`

HTTP status is allowed to vary by implementation. The harness defaults to
accepting `200` and `409` via `SEARCH_PAGE_E2E_EXPECT_CAPTCHA_STATUSES` and
`SEARCH_E2E_FETCH_VERIFY_STATUSES`, but the body must still be structured.

The page also must visibly show:

- `Human verification required`
- `Open Verification Window`
- Fetch Browser View with `engine=fetch` and `action=read`

### Verification Window Behavior

The page harness treats this as a pass only when the page uses the in-app
verification bridge. The driver observes the real bridge path used by the page:

```text
window.electronAPI.app.openVerificationWindow
```

A verification pass requires:

- the page attempts to call the in-app bridge when auto-open is expected
- the button remains visible after auto-open
- the bridge payload matches the captcha envelope URL, partition, and proxy mode

### Logging Pass Criteria

Discovery Fetch logging counts as part of the release gate. A passing log entry
for `/v1/ext/fetch` must expose a `details.discovery` object with:

- `url`
- `selectedRenderStrategy`
- `finalFetchMethod`
- `actionsTaken`
- `verificationDetected`
- `originalSourceDetected`
- `qualityScore`

The API harness can enforce this strictly with:

```text
SEARCH_E2E_REQUIRE_FETCH_LOG=1
```

## API Coverage Matrix

### Search routes

Required route families:

```http
GET /v1/ext/search/:engine/:action
GET /v1/ext/search/mega/:action
GET /v1/search/:engine/:action
GET /v1/search/mega/:action
```

### Fetch route

Required route:

```http
POST /v1/ext/fetch
```

Default live scenarios exercised by `tests/e2e/search_api_e2e.js`:

1. `docs`
   - default URL: Electron BrowserWindow docs
   - expects successful extraction
2. `browser`
   - default URL: MSN regression article
   - expects browser fallback contract
3. `verify`
   - default URL: CNN verification article
   - expects structured captcha envelope

Select scenarios with:

```text
SEARCH_E2E_FETCH_SCENARIOS=docs,browser,verify
```

## Page Harness Env Controls

`tests/e2e/search_page_e2e.js` is the stable wrapper entrypoint. Important env
controls:

| Env | Purpose |
| --- | --- |
| `SEARCH_PAGE_E2E_MODE` | `search`, `ai`, or `fetch` |
| `SEARCH_PAGE_E2E_FETCH_URL` | live fetch target |
| `SEARCH_PAGE_E2E_FETCH_MODE` | `readable` or `full` |
| `SEARCH_PAGE_E2E_FETCH_FORMAT` | `markdown`, `text`, or `html` |
| `SEARCH_PAGE_E2E_FETCH_RENDER` | `auto`, `http`, or `browser` |
| `SEARCH_PAGE_E2E_FETCH_MAX_CHARS` | fetch max chars |
| `SEARCH_PAGE_E2E_FETCH_TIMEOUT_MS` | fetch timeout |
| `SEARCH_PAGE_E2E_FETCH_INCLUDE_LINKS` | fetch links toggle |
| `SEARCH_PAGE_E2E_FETCH_INCLUDE_IMAGES` | fetch images toggle |
| `SEARCH_PAGE_E2E_EXPECT_CAPTCHA` | require captcha branch |
| `SEARCH_PAGE_E2E_EXPECT_CAPTCHA_STATUSES` | allowed captcha HTTP statuses |
| `SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD` | expected `fetch_method` |
| `SEARCH_PAGE_E2E_EXPECT_ACTIONS` | required `actions_taken` values |
| `SEARCH_PAGE_E2E_EXPECT_QUALITY_SIGNALS` | required quality signals |
| `SEARCH_PAGE_E2E_EXPECT_PUBLISHER` | require publisher metadata |
| `SEARCH_PAGE_E2E_EXPECT_ORIGINAL_SOURCE` | require original source metadata |
| `SEARCH_PAGE_E2E_EXPECT_FINAL_URL_INCLUDES` | substring expected in `final_url` |
| `SEARCH_PAGE_E2E_EXPECT_TITLE_INCLUDES` | substring expected in title |
| `SEARCH_PAGE_E2E_MIN_PREVIEW_LENGTH` | minimum preview chars |
| `SEARCH_PAGE_E2E_MIN_EXCERPT_LENGTH` | minimum excerpt chars |
| `SEARCH_PAGE_E2E_MIN_LINKS` | minimum extracted links |
| `SEARCH_PAGE_E2E_MIN_QUALITY_SCORE` | minimum quality score |
| `SEARCH_PAGE_E2E_EXPECT_PROXY_MODE` | expected Browser View proxy mode |
| `SEARCH_PAGE_E2E_EXPECT_VERIFY_PROXY_MODE` | expected captcha proxy mode |
| `SEARCH_PAGE_E2E_EXPECT_VERIFY_PARTITION` | expected captcha partition substring |
| `SEARCH_PAGE_E2E_EXPECT_VERIFY_URL_INCLUDES` | expected captcha verify URL substring |
| `SEARCH_PAGE_E2E_EXPECT_AUTO_VERIFY` | require auto-open bridge call |
| `SEARCH_PAGE_E2E_DELEGATE_VERIFY_WINDOW` | optionally allow the real bridge call to proceed |

## API Harness Env Controls

Important `tests/e2e/search_api_e2e.js` env controls:

| Env | Purpose |
| --- | --- |
| `SEARCH_E2E_BASE_URL` | proxy base |
| `SEARCH_E2E_SEED` | stable query seed |
| `SEARCH_E2E_ACTIONS` | search actions, default `search,news` |
| `SEARCH_E2E_ROUTE_TYPES` | `ext`, `compat`, or both |
| `SEARCH_E2E_ENGINES` | engine list |
| `SEARCH_E2E_FETCH_SCENARIOS` | `docs`, `browser`, `verify` |
| `SEARCH_E2E_FETCH_MODE` | fetch request mode |
| `SEARCH_E2E_FETCH_FORMAT` | fetch request format |
| `SEARCH_E2E_FETCH_RENDER` | fetch request render strategy |
| `SEARCH_E2E_FETCH_PROXY_MODE` | fetch proxy mode |
| `SEARCH_E2E_FETCH_TIMEOUT_MS` | fetch timeout |
| `SEARCH_E2E_FETCH_MAX_CHARS` | fetch max chars |
| `SEARCH_E2E_FETCH_INCLUDE_LINKS` | include links |
| `SEARCH_E2E_FETCH_INCLUDE_IMAGES` | include images |
| `SEARCH_E2E_FETCH_DOCS_*` | docs-scenario success expectations |
| `SEARCH_E2E_FETCH_BROWSER_*` | browser-fallback expectations |
| `SEARCH_E2E_FETCH_VERIFY_*` | verification expectations |
| `SEARCH_E2E_REQUIRE_FETCH_LOG` | require discovery fetch log coverage |

## Representative Release Commands

```bash
SEARCH_E2E_BASE_URL='http://127.0.0.1:8081' node tests/e2e/search_api_e2e.js

SEARCH_PAGE_E2E_MODE=fetch \
SEARCH_PAGE_E2E_FETCH_URL='https://www.electronjs.org/docs/latest/api/browser-window' \
node tests/e2e/search_page_e2e.js

SEARCH_PAGE_E2E_MODE=fetch \
SEARCH_PAGE_E2E_FETCH_URL='https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp' \
SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD=browser \
SEARCH_PAGE_E2E_EXPECT_PUBLISHER=1 \
SEARCH_PAGE_E2E_EXPECT_ORIGINAL_SOURCE=1 \
SEARCH_PAGE_E2E_EXPECT_ACTIONS='fallback:browser' \
SEARCH_PAGE_E2E_MIN_QUALITY_SCORE=0.6 \
node tests/e2e/search_page_e2e.js

SEARCH_PAGE_E2E_MODE=fetch \
SEARCH_PAGE_E2E_FETCH_URL='https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel' \
SEARCH_PAGE_E2E_EXPECT_CAPTCHA=1 \
SEARCH_PAGE_E2E_EXPECT_AUTO_VERIFY=1 \
node tests/e2e/search_page_e2e.js
```

## Final Release Gate

This slice is ready only when:

1. Search page E2E still works through the stable `tests/e2e/search_page_e2e.js`
   entrypoint.
2. Search API E2E validates real Search plus rich Fetch success/fallback/captcha
   contracts.
3. Fetch page E2E asserts both rendered UI and structured response fields.
4. Verification behavior is observed through the in-app app bridge, not an
   external browser.

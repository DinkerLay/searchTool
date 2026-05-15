# Traditional Search E2E Acceptance Spec

This document defines what counts as a passing end-to-end test for the
traditional search feature. A search E2E is not considered valid if it only
checks `/health`, uses a mock server, or runs against a separate fake port.

## Required Test Scripts

The search feature needs seven test entry points:

| Script | Purpose | Must start app | Must use real search |
| --- | --- | --- | --- |
| `npm run test:search:parser` | Deterministic parser/normalizer coverage | No | No |
| `npm run e2e:search:api` | Verify an already running real proxy API | No | Yes |
| `npm run e2e:search:dev` | Required real app E2E for Bing/Google web and news | Yes | Yes |
| `npm run e2e:search:dev:news` | Real app E2E for Bing/Google news search | Yes | Yes |
| `npm run e2e:search:dev:all` | Broader real app E2E across each engine's supported actions | Yes | Yes |
| `npm run e2e:search:page` | Real Search page E2E: input query, select provider, click search, render results | Yes | Yes |
| `npm run e2e:search:ui` | Search page route/source smoke check | No | No |

The default real app E2E port is the Chat2API proxy port:

```text
http://127.0.0.1:8080
```

Do not introduce a second default service port for the search harness. If a
custom port is needed for local conflict debugging, it must be opt-in through
`SEARCH_DEV_E2E_PORT`.

## Passing Definition

A full real E2E pass means all of these conditions are true:

1. The harness starts `npm run dev` itself.
2. The app starts the normal Chat2API proxy on `127.0.0.1:8080`.
3. `/health` reports the proxy as running.
4. `/v1/search/mega/engines` returns the enabled engines.
5. The harness performs real search requests through `/v1/search/...`.
6. Browser View status changes during the run and returns observable state.
7. Search results are returned to stdout in a compact summary.
8. Request logs and statistics record the search requests.
9. The harness shuts down the spawned dev process.
10. Bing and Google both pass `search` and `news` with real non-empty results.
11. The Search page supports entering a query, selecting a provider, and showing
    that provider's returned results.
12. Broader E2E only skips an engine/action pair when the engine explicitly does
    not support that action, for example DuckDuckGo news.

## Browser UI Flow

When validating the renderer page manually or with browser automation, the flow
must use the real app, not a static page fixture.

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
- The Search page has a query input.
- The page exposes action choices: Web, News, Image.
- The page exposes provider choices: Mega and individual engines.
- The page exposes engine toggles for Bing, Baidu, DuckDuckGo, and Google.
- The page shows Browser View status, including mode, engine, action, URL,
  proxy mode, resolved proxy, and current status.

Required UI actions:

1. Type or randomize a query.
2. Select `Web`.
3. Select `Mega`.
4. Keep at least Bing, Baidu, and DuckDuckGo enabled.
5. Click the search submit control.
6. Wait for results or structured per-engine failures.
7. Switch to `News`.
8. Run a second search.
9. Select a single engine, for example Bing.
10. Run a third search.
11. Select Google as the provider and run both Web and News searches.

Expected visible result:

- The result list renders titles, URLs, snippets, engine names, and ranks.
- Mega search renders merged clusters when `merge=true`.
- Per-engine status is visible for success and failure cases.
- Bing and Google Web and News searches render at least one result.
- Browser View status changes from idle/running to loaded/extracted or failed.

Automated page E2E:

```bash
npm run e2e:search:page
```

The page E2E must start the same dev app and proxy, open
`http://127.0.0.1:5173/#/search`, type a query, switch Provider to selected
provider mode, choose an engine, click Search, and assert that result cards,
provider badges, and Browser View details are visible.

## API Flow

The API E2E must use the Chat2API proxy base URL:

```text
http://127.0.0.1:8080
```

Required calls:

```http
GET /v1/search/bing/search?text=<random>&limit=3
GET /v1/search/baidu/search?text=<random>&limit=3
GET /v1/search/duckduckgo/search?text=<random>&limit=3
GET /v1/search/google/search?text=<random>&limit=3
GET /v1/search/mega/search?text=<random>&engines=bing,baidu,duckduckgo,google&mode=balanced&dedupe=true&merge=true&limit=3
GET /v1/search/mega/news?text=<random>&engines=bing,baidu,google&mode=balanced&dedupe=true&merge=true&limit=3
GET /v1/search/browser-view/status
GET /v1/search/stats
GET /v1/search/logs/recent?limit=20
```

Every E2E run must print this summary to stdout:

```json
{
  "seed": "string",
  "base": "http://127.0.0.1:8080",
  "actions": ["search"],
  "queries": {
    "search": "random query"
  },
  "engines": ["bing"],
  "results": [
    {
      "engine": "bing",
      "action": "search",
      "status": 200,
      "count": 3,
      "top": {
        "title": "string",
        "url": "https://example.com",
        "snippet": "string"
      }
    }
  ],
  "mega": [
    {
      "action": "search",
      "status": 200,
      "count": 6,
      "clusters": 4
    }
  ],
  "browserView": {
    "mode": "hidden",
    "status": "idle",
    "proxyMode": "system",
    "resolvedProxy": "DIRECT"
  }
}
```

The exact query is intentionally random, but it must be reproducible with
`SEARCH_E2E_SEED`.

## Response Assertions

For a successful single-engine response:

- HTTP status is `200`.
- `query.text` equals the submitted query.
- `query.engine` equals the selected engine.
- `query.action` equals the selected action.
- `results` is an array.
- For `search` and `news`, Bing and Google each return at least one result.
- Each returned result has `title`, `url`, `snippet`, `engine`, `rank`, and
  `sourceType`.
- `meta.latency_ms` is present.
- `meta.engines_queried` includes the engine.

For a successful mega response:

- HTTP status is `200`.
- `results` is an array.
- `clusters` is an array when `merge=true`.
- `meta.engines_queried` contains the requested engines.
- Failed engines appear in `meta.engines_failed`.
- Failure details appear in `meta.engine_errors`.
- A single engine failure does not fail mega search if at least one engine
  returned a usable response.

Allowed external failures:

No external failure is allowed for the required `npm run e2e:search:dev` pass.
Bing and Google must both return HTTP `200` and at least one result for
`search` and `news`.

Disallowed failures:

- Unhandled exception.
- Renderer crash.
- Koa route crash.
- Empty or malformed JSON.
- Proxy runs on a hidden second port by default.
- Search succeeds only because a fixture or mock server returned data.
- Google `CAPTCHA` or `TIMEOUT` in the required E2E pass.
- Empty news results for Bing or Google.

## Browser View Assertions

Browser View is part of the E2E acceptance criteria because the feature relies
on Electron browser execution.

`GET /v1/search/browser-view/status` must return:

- `mode`: `hidden`, `dock`, or `window`.
- `active`: boolean.
- `engine`: current engine or null.
- `action`: current action or null.
- `url`: current loaded search URL or null.
- `status`: current lifecycle state.
- `message`: human-readable state detail.
- `proxyMode`: `system` unless explicitly overridden.
- `resolvedProxy`: the proxy resolved by Electron for the current search URL.

During a real search run, the status must show at least one active browser
navigation. After the run, the final state can be idle, extracted, failed, or
timed out, but it must be structured and queryable.

## Log Assertions

Search requests must be written into the same request log/statistics path used
by Chat2API proxy requests.

Each log entry must include:

- method
- URL path
- query text
- action
- engine or engine list
- mode for mega search
- HTTP status
- latency
- result count
- failed engines
- error reason when failed

Logs must not include:

- cookies
- proxy credentials
- full raw HTML unless artifact mode is explicitly enabled
- sensitive account credentials

Stats must record:

- total search requests
- successful search requests
- failed search requests
- per-engine usage
- average latency
- cache hit/miss behavior when cache is enabled
- circuit breaker state

The E2E harness must call `/v1/search/stats` after search requests and assert
that the total search request count increased.

## Artifact Assertions

When artifact mode is enabled:

```bash
SEARCH_E2E_ARTIFACTS=1 npm run e2e:search:dev
```

The run should write artifacts under:

```text
tests/artifacts/search/<run-id>/
```

Expected files:

- `manifest.json`
- `<engine>-<action>.html`
- `<engine>-<action>.png`
- `<engine>-<action>-results.json`

Artifacts are for debugging only. They must not be required for a normal pass
unless `SEARCH_E2E_ARTIFACTS=1` is set.

## Minimum Merge Gate

Before merging the feature, run:

```bash
npm run build
npm run test:search:parser
npm run e2e:search:ui
npm run e2e:search:page
npm run e2e:search:dev
```

Before claiming broad search coverage, run:

```bash
npm run e2e:search:dev:news
npm run e2e:search:dev:all
```

The final report must include:

- commands run
- seed used
- queries used
- engines tested
- top result title/URL per successful engine
- mega result count and cluster count
- Browser View final status
- log/stat assertion result
- confirmation that Bing and Google Web/News passed with non-empty results

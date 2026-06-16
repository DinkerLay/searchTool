# Fetch Intelligent Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** turn Discovery `Fetch` into an intelligent in-app webpage extraction pipeline that uses the current Electron browser context, performs required interaction, and returns agent-ready markdown/text plus structured source metadata.

**Architecture:** keep acquisition inside the existing Electron app, not the system browser. Split fetch into acquisition, interaction, extraction, site-rule, quality, and output layers so that generic behavior stays merge-friendly and site-specific behavior stays isolated.

**Tech Stack:** Electron `BrowserWindow`/`session`, React 18, TypeScript, Koa, existing Discovery routes, `@mozilla/readability`, `linkedom`, `turndown`, Node test runner, existing Discovery E2E harness.

---

## Scope

This plan covers the full intelligent fetch subsystem:

1. HTTP and browser acquisition using the current Electron browser context
2. automated interaction for gated article pages
3. shadow DOM-aware extraction
4. site rule registry for host-specific behavior
5. extraction quality scoring and fallback escalation
6. structured metadata for original source attribution
7. renderer observability for actions taken and extraction quality
8. unit, page, API, and live E2E verification

This plan does **not** cover:

- traditional search routing changes
- provider-native AI Search changes
- replacing the current app with Crawl4AI / Firecrawl / a Python sidecar

---

## Locked Constraints

1. Browser interaction must run in the current Electron app browser context.
2. CAPTCHA / human verification must open in-app, never the system browser.
3. Proxy mode, cookies, and partitions must stay aligned with the app's active Electron session model.
4. `Fetch` must remain accessible via `/v1/ext/fetch` and the Discovery `Fetch` tab.
5. `Fetch` responses must be useful for local agents without post-processing.

---

## File Structure

### New main-process files

- `src/extensions/discovery/main/fetch/contracts.ts`
  - shared request/response/action/quality types
- `src/extensions/discovery/main/fetch/orchestrator.ts`
  - top-level strategy selection and pipeline control
- `src/extensions/discovery/main/fetch/acquisition/http.ts`
  - HTTP acquisition using Electron `session.fetch`
- `src/extensions/discovery/main/fetch/acquisition/browser.ts`
  - browser acquisition using hidden in-app `BrowserWindow`
- `src/extensions/discovery/main/fetch/browserSnapshot.ts`
  - shadow-aware DOM snapshot collection
- `src/extensions/discovery/main/fetch/interaction/index.ts`
  - policy registry
- `src/extensions/discovery/main/fetch/interaction/continueReading.ts`
  - generic “Continue reading / Read more / Expand” click policy
- `src/extensions/discovery/main/fetch/interaction/cookieConsent.ts`
  - low-risk cookie / consent accept policy
- `src/extensions/discovery/main/fetch/interaction/lazyScroll.ts`
  - scroll / viewport wake-up policy for lazy bodies
- `src/extensions/discovery/main/fetch/quality.ts`
  - extraction quality scoring
- `src/extensions/discovery/main/fetch/sites/index.ts`
  - site rule registry
- `src/extensions/discovery/main/fetch/sites/msn.ts`
  - MSN/rehosted article handling
- `src/extensions/discovery/main/fetch/sites/cnn.ts`
  - CNN verification / extraction hints

### Existing main-process files to modify

- `src/extensions/discovery/main/fetch/request.ts`
- `src/extensions/discovery/main/fetch/service.ts`
- `src/extensions/discovery/main/fetch/extractor.ts`
- `src/extensions/discovery/main/routes/fetch.ts`
- `src/extensions/discovery/shared/captcha.ts`
- `src/main/search/browser/BrowserViewManager.ts`
- `src/main/window/verificationWindow.ts`

### Renderer files to modify or add

- `src/renderer/src/pages/Search.tsx`
- `src/extensions/discovery/renderer/components/FetchActionsLog.tsx`
- `src/extensions/discovery/renderer/components/FetchQualityBadge.tsx`
- `src/extensions/discovery/renderer/components/FetchSourceSummary.tsx`

### Test files

- `tests/search/unit/captcha-envelope.test.ts`
- `tests/search/unit/discovery-browser-snapshot.test.ts`
- `tests/search/unit/discovery-fetch-request.test.ts`
- `tests/search/unit/discovery-fetch-extractor.test.ts`
- `tests/search/unit/discovery-fetch-service-source.test.mjs`
- `tests/search/unit/discovery-fetch-interaction.test.ts`
- `tests/search/unit/discovery-fetch-quality.test.ts`
- `tests/search/unit/discovery-site-rules.test.ts`
- `tests/renderer/discovery-page.test.mjs`
- `tests/e2e/search_api_e2e.js`
- `tests/e2e/search_page_driver.js`
- `tests/e2e/search_page_e2e.js`

---

## Output Contract

Target fetch response shape:

```json
{
  "ok": true,
  "url": "https://example.com",
  "final_url": "https://example.com/final",
  "title": "Example title",
  "site_name": "MSN",
  "publisher": "FOX News",
  "original_source_url": "https://www.foxnews.com/politics/supreme-court-declines-revive-carter-page-lawsuit-fbi-surveillance-tied-trump-russia-probe",
  "published_at": "2026-06-16T09:00:00Z",
  "byline": "Author",
  "excerpt": "Short excerpt",
  "markdown": "# Supreme Court declines to revive Carter Page lawsuit\n\nThe court declined to reopen the surveillance-related case tied to the Trump-Russia probe.",
  "text": "Supreme Court declines to revive Carter Page lawsuit. The court declined to reopen the surveillance-related case tied to the Trump-Russia probe.",
  "links": [],
  "content_type": "text/html",
  "fetch_method": "http",
  "actions_taken": [
    "acquire:http",
    "fallback:browser",
    "interact:continue-reading",
    "extract:shadow-dom"
  ],
  "quality": {
    "score": 0.91,
    "signals": [
      "sufficient-length",
      "heading-found",
      "original-source-found"
    ]
  }
}
```

Required fetch log details shape:

```json
{
  "path": "/v1/ext/fetch",
  "status": 200,
  "details": {
    "discovery": {
      "url": "https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp",
      "selectedRenderStrategy": "auto",
      "finalFetchMethod": "browser",
      "actionsTaken": [
        "acquire:http",
        "fallback:browser",
        "interact:continue-reading",
        "extract:shadow-dom"
      ],
      "verificationDetected": false,
      "originalSourceDetected": true,
      "qualityScore": 0.91
    }
  }
}
```

Structured verification response shape:

```json
{
  "reason": "captcha_required",
  "engine": "fetch",
  "action": "read",
  "verify_url": "https://example.com/challenge",
  "verify_partition": "persist:discovery-fetch-browser",
  "verify_proxy_mode": "system",
  "message": "Human verification required before the page content can be fetched."
}
```

---

## Task 1: Introduce fetch contracts and response fields

**Files:**
- Create: `src/extensions/discovery/main/fetch/contracts.ts`
- Modify: `src/extensions/discovery/main/fetch/service.ts`
- Test: `tests/search/unit/discovery-fetch-quality.test.ts`
- Test: `tests/search/unit/captcha-envelope.test.ts`

- [ ] **Step 1: Write the failing unit test for response contracts**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeFetchQuality, normalizeActionsTaken } from '../../../src/extensions/discovery/main/fetch/contracts.ts'

test('normalizes quality score and signals', () => {
  const result = normalizeFetchQuality({
    score: 1.4,
    signals: ['sufficient-length', 'heading-found'],
  })

  assert.equal(result.score, 1)
  assert.deepEqual(result.signals, ['sufficient-length', 'heading-found'])
})

test('deduplicates action labels while preserving order', () => {
  assert.deepEqual(
    normalizeActionsTaken([
      'acquire:http',
      'fallback:browser',
      'fallback:browser',
      'extract:shadow-dom',
    ]),
    ['acquire:http', 'fallback:browser', 'extract:shadow-dom'],
  )
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
node --test tests/search/unit/discovery-fetch-quality.test.ts
```

Expected: FAIL with missing module or missing export error.

- [ ] **Step 3: Add the contract helpers**

```ts
export interface FetchQuality {
  score: number
  signals: string[]
}

export function normalizeFetchQuality(input?: Partial<FetchQuality>): FetchQuality {
  return {
    score: Math.max(0, Math.min(1, Number(input?.score ?? 0))),
    signals: Array.from(new Set(input?.signals ?? [])),
  }
}

export function normalizeActionsTaken(actions: string[]): string[] {
  return Array.from(new Set(actions.filter(Boolean)))
}
```

- [ ] **Step 4: Thread `actions_taken`, `publisher`, `original_source_url`, and `quality` into the fetch response type**

```ts
export interface DiscoveryFetchResponse {
  ok?: boolean
  url: string
  final_url: string
  title?: string
  site_name?: string
  publisher?: string
  original_source_url?: string
  published_at?: string
  byline?: string
  excerpt?: string
  markdown?: string
  text?: string
  html?: string
  links?: Array<{ text: string; url: string }>
  content_type?: string
  fetch_method: 'http' | 'browser'
  actions_taken?: string[]
  quality?: FetchQuality
}
```

- [ ] **Step 5: Run the test again**

Run:

```bash
node --test tests/search/unit/discovery-fetch-quality.test.ts
```

Expected: PASS.

- [ ] **Step 6: Extend captcha envelope coverage for fetch verification metadata**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { buildCaptchaEnvelope } from '../../../src/extensions/discovery/shared/captcha.ts'

test('preserves fetch verification partition and proxy mode', () => {
  const envelope = buildCaptchaEnvelope({
    engine: 'fetch',
    action: 'read',
    verifyUrl: 'https://www.cnn.com/challenge',
    verifyPartition: 'persist:discovery-fetch-browser',
    verifyProxyMode: 'system',
    message: 'Human verification required before the page content can be fetched.',
  })

  assert.equal(envelope.engine, 'fetch')
  assert.equal(envelope.action, 'read')
  assert.equal(envelope.verify_partition, 'persist:discovery-fetch-browser')
  assert.equal(envelope.verify_proxy_mode, 'system')
})
```

- [ ] **Step 7: Run the contract and captcha tests**

Run:

```bash
node --test tests/search/unit/discovery-fetch-quality.test.ts tests/search/unit/captcha-envelope.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/extensions/discovery/main/fetch/contracts.ts src/extensions/discovery/main/fetch/service.ts tests/search/unit/discovery-fetch-quality.test.ts tests/search/unit/captcha-envelope.test.ts
git commit -m "feat: add fetch response contracts"
```

---

## Task 2: Split acquisition into HTTP and browser stages

**Files:**
- Create: `src/extensions/discovery/main/fetch/acquisition/http.ts`
- Create: `src/extensions/discovery/main/fetch/acquisition/browser.ts`
- Create: `src/extensions/discovery/main/fetch/orchestrator.ts`
- Modify: `src/extensions/discovery/main/fetch/service.ts`
- Modify: `src/main/search/browser/BrowserViewManager.ts`
- Test: `tests/search/unit/discovery-fetch-request.test.ts`
- Test: `tests/search/unit/discovery-fetch-service-source.test.mjs`

- [ ] **Step 1: Write the failing source-isolation test and lock the fallback heuristic input**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('fetch service delegates acquisition to orchestrator helpers', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/fetch/service.ts'), 'utf8')

  assert.match(source, /runFetchPipeline/)
  assert.doesNotMatch(source, /new BrowserWindow\(/)
  assert.doesNotMatch(source, /session\.fromPartition\('persist:discovery-fetch-http'\)/)
})
```

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { shouldFallbackToBrowser } from '../../../src/extensions/discovery/main/fetch/request.ts'

test('browser fallback stays enabled for shell-only HTML', () => {
  const result = shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html',
    textLength: 61,
    html: '<html><body><div id="root"></div><script>hydrate()</script></body></html>',
  })

  assert.equal(result, true)
})

test('browser fallback is not required for substantial extracted text', () => {
  const result = shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html',
    textLength: 1800,
    html: '<html><body><article><h1>George Conway vows to put Trump away for good in bid for Congress</h1><p>Substantial readable body text is already present.</p></article></body></html>',
  })

  assert.equal(result, false)
})
```

- [ ] **Step 2: Run the request and source tests**

Run:

```bash
node --test tests/search/unit/discovery-fetch-request.test.ts tests/search/unit/discovery-fetch-service-source.test.mjs
```

Expected:

- `tests/search/unit/discovery-fetch-request.test.ts` PASS, locking the heuristic inputs
- `tests/search/unit/discovery-fetch-service-source.test.mjs` FAIL because `service.ts` still owns `BrowserWindow` and `session` logic

- [ ] **Step 3: Move HTTP and browser acquisition into focused files**

```ts
export interface PageAcquisitionResult {
  rawHtml: string
  contentType: string
  extracted: DiscoveryFetchResponse
  actionsTaken: string[]
}

export async function fetchViaHttp(
  request: DiscoveryFetchRequest,
): Promise<PageAcquisitionResult | CaptchaEnvelope> {
  const fetchSession = session.fromPartition('persist:discovery-fetch-http')
  await fetchSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })

  const response = await fetchSession.fetch(request.url, {
    method: 'GET',
    headers: {
      'user-agent': FETCH_USER_AGENT,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  })

  const finalUrl = response.url || request.url
  const contentType = response.headers.get('content-type') || ''
  const rawHtml = await response.text()

  if (hasCaptchaText(`${finalUrl}\n${rawHtml}`)) {
    return buildCaptchaEnvelope({
      engine: 'fetch',
      action: 'read',
      verifyUrl: finalUrl,
      verifyPartition: 'persist:discovery-fetch-http',
      verifyProxyMode: request.proxyMode,
      message: 'Human verification required before the page content can be fetched.',
    })
  }

  return {
    rawHtml,
    contentType,
    actionsTaken: ['acquire:http'],
    extracted: {
      ok: true,
      url: request.url,
      final_url: finalUrl,
      content_type: contentType,
      fetch_method: 'http',
      ...extractFetchContentFromHtml({
        html: rawHtml,
        url: finalUrl,
        mode: request.mode,
        format: request.format,
        maxChars: request.maxChars,
        includeLinks: request.includeLinks,
        includeImages: request.includeImages,
      }),
    },
  }
}

export async function fetchViaBrowser(
  request: DiscoveryFetchRequest,
): Promise<PageAcquisitionResult | CaptchaEnvelope> {
  const partition = 'persist:discovery-fetch-browser'
  const browserSession = session.fromPartition(partition)
  await browserSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })
  await browserSession.setUserAgent(FETCH_USER_AGENT)

  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      partition,
      javascript: true,
    },
  })

  let navigationError: Error | null = null

  try {
    browserViewManager.update({
      active: true,
      source: 'fetch',
      engine: 'fetch',
      action: 'read',
      url: request.url,
      proxyMode: request.proxyMode,
      status: 'navigating',
      message: 'Fetch browser fallback started',
    })

    void win.loadURL(request.url).catch((error) => {
      navigationError = error instanceof Error ? error : new Error(String(error))
    })

    const startedAt = Date.now()
    let latestSnapshot = { readyState: 'loading', textLength: 0, text: '' }

    while (Date.now() - startedAt < request.timeoutMs) {
      const state = await win.webContents.executeJavaScript(BROWSER_READINESS_SCRIPT)
        .catch(() => ({ readyState: 'loading', textLength: 0, text: '' }))
      latestSnapshot = state

      if (hasCaptchaText(state.text || '')) {
        browserViewManager.update({
          active: true,
          source: 'fetch',
          engine: 'fetch',
          action: 'read',
          url: win.webContents.getURL() || request.url,
          proxyMode: request.proxyMode,
          status: 'verification-pending',
          message: 'Fetch requires human verification',
        })
        return buildCaptchaEnvelope({
          engine: 'fetch',
          action: 'read',
          verifyUrl: win.webContents.getURL() || request.url,
          verifyPartition: partition,
          verifyProxyMode: request.proxyMode,
          message: 'Human verification required before the page content can be fetched.',
        })
      }

      if (isBrowserPageReadyForExtraction({ readyState: state.readyState, textLength: state.textLength })) {
        const finalSnapshot = await win.webContents.executeJavaScript(BROWSER_EXTRACTION_SCRIPT)
          .catch(() => latestSnapshot)
        const finalUrl = finalSnapshot.href || win.webContents.getURL() || request.url
        const html = finalSnapshot.html || ''
        const contentType = finalSnapshot.contentType || 'text/html'
        const resolvedProxy = await browserSession.resolveProxy(finalUrl).catch(() => '')

        browserViewManager.update({
          active: false,
          source: 'fetch',
          engine: 'fetch',
          action: 'read',
          url: finalUrl,
          proxyMode: request.proxyMode,
          resolvedProxy,
          status: 'extracted',
          message: 'Fetch browser extraction complete',
        })

        return {
          rawHtml: html,
          contentType,
          actionsTaken: ['acquire:browser', 'extract:shadow-dom'],
          extracted: {
            ok: true,
            url: request.url,
            final_url: finalUrl,
            content_type: contentType,
            fetch_method: 'browser',
            ...extractFetchContentFromHtml({
              html,
              url: finalUrl,
              mode: request.mode,
              format: request.format,
              maxChars: request.maxChars,
              includeLinks: request.includeLinks,
              includeImages: request.includeImages,
            }),
          },
        }
      }

      if (navigationError) throw navigationError
      await new Promise((resolve) => setTimeout(resolve, 500))
    }

    throw new Error(`Browser fetch page did not become readable within ${request.timeoutMs}ms`)
  } finally {
    if (navigationError) {
      browserViewManager.update({
        active: false,
        source: 'fetch',
        engine: 'fetch',
        action: 'read',
        url: request.url,
        proxyMode: request.proxyMode,
        status: 'failed',
        message: navigationError.message,
      })
    }
    if (!win.isDestroyed()) win.destroy()
  }
}
```

- [ ] **Step 4: Create the orchestrator**

```ts
function finalizeResponse(result: PageAcquisitionResult): DiscoveryFetchResponse {
  return {
    ...result.extracted,
    actions_taken: normalizeActionsTaken(result.actionsTaken),
  }
}

export interface BrowserViewSnapshot {
  active: boolean
  mode: BrowserViewMode
  source?: 'search' | 'fetch'
  engine?: string
  action?: string
  url?: string
  partition?: string
  status?: string
  message?: string
  proxyMode?: 'system' | 'none'
  resolvedProxy?: string
  updatedAt: number
}

export async function runFetchPipeline(
  request: DiscoveryFetchRequest,
): Promise<DiscoveryFetchResponse | CaptchaEnvelope> {
  const httpResult = await fetchViaHttp(request)
  if ('reason' in httpResult) return httpResult

  if (request.render === 'http') return finalizeResponse(httpResult)

  if (request.render === 'browser') {
    const browserResult = await fetchViaBrowser(request)
    return 'reason' in browserResult ? browserResult : finalizeResponse(browserResult)
  }

  const retryInBrowser = shouldFallbackToBrowser({
    render: request.render,
    contentType: httpResult.contentType,
    textLength: httpResult.extracted.text?.length || 0,
    html: httpResult.rawHtml,
  })

  if (!retryInBrowser) return finalizeResponse(httpResult)

  const browserResult = await fetchViaBrowser(request)
  if ('reason' in browserResult) return browserResult

  browserResult.actionsTaken = normalizeActionsTaken([
    ...httpResult.actionsTaken,
    'fallback:browser',
    ...browserResult.actionsTaken,
  ])

  return finalizeResponse(browserResult)
}
```

- [ ] **Step 5: Update the source-level test so `service.ts` no longer contains monolithic acquisition logic**

```js
assert.match(source, /runFetchPipeline/)
assert.doesNotMatch(source, /new BrowserWindow\(/)
assert.doesNotMatch(source, /session\.fromPartition\('persist:discovery-fetch-http'\)/)
```

- [ ] **Step 6: Run tests**

Run:

```bash
node --test tests/search/unit/discovery-fetch-request.test.ts tests/search/unit/discovery-fetch-service-source.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/extensions/discovery/main/fetch/acquisition/http.ts src/extensions/discovery/main/fetch/acquisition/browser.ts src/extensions/discovery/main/fetch/orchestrator.ts src/extensions/discovery/main/fetch/service.ts tests/search/unit/discovery-fetch-request.test.ts tests/search/unit/discovery-fetch-service-source.test.mjs
git commit -m "refactor: split fetch acquisition and orchestrator"
```

---

## Task 3: Make browser snapshots shadow DOM-aware

**Files:**
- Create: `src/extensions/discovery/main/fetch/browserSnapshot.ts`
- Modify: `src/extensions/discovery/main/fetch/acquisition/browser.ts`
- Test: `tests/search/unit/discovery-browser-snapshot.test.ts`
- Test: `tests/search/unit/discovery-fetch-service-source.test.mjs`

- [ ] **Step 1: Write the failing snapshot test**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'

import { createBrowserExtractionSnapshot } from '../../../src/extensions/discovery/main/fetch/browserSnapshot.ts'

test('browser snapshot includes text and html from open shadow roots', () => {
  const { document } = parseHTML('<cp-article id="host"></cp-article>')
  const host = document.getElementById('host')
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = '<article><h1>Headline</h1><p>Full article body.</p></article>'

  const snapshot = createBrowserExtractionSnapshot(document)

  assert.match(snapshot.text, /Full article body/)
  assert.match(snapshot.html, /Full article body/)
  assert.ok(snapshot.textLength > 10)
})
```

- [ ] **Step 2: Run the snapshot test to verify it fails**

Run:

```bash
node --test tests/search/unit/discovery-browser-snapshot.test.ts
```

Expected: FAIL before implementation.

- [ ] **Step 3: Implement a DOM walker that serializes light DOM and open shadow roots**

```ts
export interface BrowserPageSnapshot {
  readyState?: string
  href?: string
  title?: string
  contentType?: string
  textLength: number
  text: string
  html?: string
}

function collectSnapshot(node: Node, bucket: { text: string[]; html: string[] }, includeHtml: boolean): void {
  if (node.nodeType === node.TEXT_NODE) {
    const value = (node.textContent || '').replace(/\s+/g, ' ').trim()
    if (value) bucket.text.push(value)
    return
  }

  if (!(node instanceof Element) && !(node instanceof ShadowRoot) && !(node instanceof Document)) {
    return
  }

  if (node instanceof Element) {
    const tag = node.tagName.toLowerCase()
    if (tag === 'script' || tag === 'style' || tag === 'noscript') return
    if (includeHtml && node.outerHTML) bucket.html.push(node.outerHTML)
  }

  const children = 'childNodes' in node ? Array.from(node.childNodes) : []
  children.forEach((child) => collectSnapshot(child, bucket, includeHtml))

  if (node instanceof Element && node.shadowRoot) {
    collectSnapshot(node.shadowRoot, bucket, includeHtml)
  }
}

export function createBrowserExtractionSnapshot(
  documentRef: Document,
  options: { includeHtml: boolean } = { includeHtml: true },
): BrowserPageSnapshot {
  const bucket = { text: [] as string[], html: [] as string[] }
  collectSnapshot(documentRef.documentElement, bucket, options.includeHtml)

  const text = bucket.text.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const html = options.includeHtml ? bucket.html.join('\n') : undefined

  return {
    readyState: documentRef.readyState,
    href: documentRef.defaultView?.location?.href,
    title: documentRef.title,
    contentType: documentRef.contentType || 'text/html',
    textLength: text.length,
    text,
    html,
  }
}
```

- [ ] **Step 4: Use the snapshot for browser readiness checks and final extraction input**

```ts
const BROWSER_READINESS_SCRIPT = `(() => {
  const snapshot = (${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: false })
  return snapshot
})()`

const BROWSER_EXTRACTION_SCRIPT = `(() => {
  return (${createBrowserExtractionSnapshot.toString()})(document, { includeHtml: true })
})()`

const state = await win.webContents.executeJavaScript(BROWSER_READINESS_SCRIPT)
if (isBrowserPageReadyForExtraction({ readyState: state.readyState, textLength: state.textLength })) {
  isReadable = true
  break
}

const finalSnapshot = await win.webContents.executeJavaScript(BROWSER_EXTRACTION_SCRIPT)
```

- [ ] **Step 5: Run tests**

Run:

```bash
node --test tests/search/unit/discovery-browser-snapshot.test.ts tests/search/unit/discovery-fetch-service-source.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/fetch/browserSnapshot.ts src/extensions/discovery/main/fetch/acquisition/browser.ts tests/search/unit/discovery-browser-snapshot.test.ts tests/search/unit/discovery-fetch-service-source.test.mjs
git commit -m "feat: add shadow-aware browser snapshots"
```

---

## Task 4: Add intelligent interaction policies

**Files:**
- Create: `src/extensions/discovery/main/fetch/interaction/index.ts`
- Create: `src/extensions/discovery/main/fetch/interaction/continueReading.ts`
- Create: `src/extensions/discovery/main/fetch/interaction/cookieConsent.ts`
- Create: `src/extensions/discovery/main/fetch/interaction/lazyScroll.ts`
- Modify: `src/extensions/discovery/main/fetch/acquisition/browser.ts`
- Test: `tests/search/unit/discovery-fetch-interaction.test.ts`

- [ ] **Step 1: Write the failing interaction test**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { detectContinueReadingTargets } from '../../../src/extensions/discovery/main/fetch/interaction/continueReading.ts'

test('detects generic continue-reading style buttons', () => {
  const html = `
    <button>Continue reading</button>
    <button>Read more</button>
    <button>Expand</button>
  `

  const targets = detectContinueReadingTargets(html)
  assert.deepEqual(targets, ['Continue reading', 'Read more', 'Expand'])
})
```

- [ ] **Step 2: Run the interaction test to verify it fails**

Run:

```bash
node --test tests/search/unit/discovery-fetch-interaction.test.ts
```

Expected: FAIL with missing module/export.

- [ ] **Step 3: Implement the interaction policies**

```ts
export interface BrowserInteractionContext {
  clickMatchingText(labels: string[]): Promise<string[]>
  clickSelectors(selectors: string[]): Promise<string[]>
  scrollViewport(): Promise<string[]>
}

export interface InteractionPolicy {
  id: string
  applies(snapshot: BrowserPageSnapshot): boolean
  run(ctx: BrowserInteractionContext): Promise<string[]>
}
```

```ts
export const continueReadingPolicy: InteractionPolicy = {
  id: 'continue-reading',
  applies(snapshot) { return /continue reading|read more|expand/i.test(snapshot.text + snapshot.html) },
  async run(ctx) { return ctx.clickMatchingText(['Continue reading', 'Read more', 'Show more', 'Expand']) },
}
```

- [ ] **Step 4: Record interaction actions**

```ts
actionsTaken.push('interact:continue-reading')
actionsTaken.push('interact:cookie-consent')
actionsTaken.push('interact:lazy-scroll')
```

- [ ] **Step 5: Run the interaction test**

Run:

```bash
node --test tests/search/unit/discovery-fetch-interaction.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/fetch/interaction/index.ts src/extensions/discovery/main/fetch/interaction/continueReading.ts src/extensions/discovery/main/fetch/interaction/cookieConsent.ts src/extensions/discovery/main/fetch/interaction/lazyScroll.ts src/extensions/discovery/main/fetch/acquisition/browser.ts tests/search/unit/discovery-fetch-interaction.test.ts
git commit -m "feat: add intelligent fetch interaction policies"
```

---

## Task 5: Add extraction quality scoring and fallback escalation

**Files:**
- Create: `src/extensions/discovery/main/fetch/quality.ts`
- Modify: `src/extensions/discovery/main/fetch/orchestrator.ts`
- Modify: `src/extensions/discovery/main/fetch/extractor.ts`
- Test: `tests/search/unit/discovery-fetch-quality.test.ts`

- [ ] **Step 1: Add a failing quality test**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { scoreExtractionQuality } from '../../../src/extensions/discovery/main/fetch/quality.ts'

test('scores shell-only content below retry threshold', () => {
  const quality = scoreExtractionQuality({
    title: 'MSN',
    text: 'Continue reading More for You',
    markdown: 'Continue reading',
    links: [],
  })

  assert.ok(quality.score < 0.4)
  assert.match(quality.signals.join(' '), /shell-like/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
node --test tests/search/unit/discovery-fetch-quality.test.ts
```

Expected: FAIL with missing function/export.

- [ ] **Step 3: Implement the scorer**

```ts
export function scoreExtractionQuality(input: {
  title?: string
  text?: string
  markdown?: string
  links?: Array<{ text: string; url: string }>
}) {
  const signals: string[] = []
  let score = 0
  if ((input.text || '').length > 600) { score += 0.45; signals.push('sufficient-length') }
  if (/^.{10,140}$/.test(input.title || '')) { score += 0.1; signals.push('heading-found') }
  if ((input.links || []).length > 0) { score += 0.1; signals.push('links-found') }
  if (/continue reading|more for you/i.test(`${input.text} ${input.markdown}`)) { score -= 0.4; signals.push('shell-like') }
  return normalizeFetchQuality({ score, signals })
}
```

- [ ] **Step 4: Use quality to escalate strategy**

```ts
const httpQuality = scoreExtractionQuality({
  title: httpResult.extracted.title,
  text: httpResult.extracted.text,
  markdown: httpResult.extracted.markdown,
  links: httpResult.extracted.links,
})

httpResult.extracted.quality = httpQuality

if (request.render === 'auto' && httpQuality.score < 0.6) {
  const browserResult = await fetchViaBrowser(request)
  if ('reason' in browserResult) return browserResult
  browserResult.actionsTaken = normalizeActionsTaken([
    ...httpResult.actionsTaken,
    'fallback:browser',
    ...browserResult.actionsTaken,
  ])
  browserResult.extracted.quality = scoreExtractionQuality({
    title: browserResult.extracted.title,
    text: browserResult.extracted.text,
    markdown: browserResult.extracted.markdown,
    links: browserResult.extracted.links,
  })
  return finalizeResponse(browserResult)
}
```

- [ ] **Step 5: Run tests**

Run:

```bash
node --test tests/search/unit/discovery-fetch-quality.test.ts tests/search/unit/discovery-fetch-request.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/main/fetch/quality.ts src/extensions/discovery/main/fetch/orchestrator.ts src/extensions/discovery/main/fetch/extractor.ts tests/search/unit/discovery-fetch-quality.test.ts tests/search/unit/discovery-fetch-request.test.ts
git commit -m "feat: add fetch quality scoring"
```

---

## Task 6: Add site rule registry and MSN/CNN rules

**Files:**
- Create: `src/extensions/discovery/main/fetch/sites/index.ts`
- Create: `src/extensions/discovery/main/fetch/sites/msn.ts`
- Create: `src/extensions/discovery/main/fetch/sites/cnn.ts`
- Modify: `src/extensions/discovery/main/fetch/extractor.ts`
- Modify: `src/extensions/discovery/main/fetch/orchestrator.ts`
- Test: `tests/search/unit/discovery-site-rules.test.ts`

- [ ] **Step 1: Write the failing site-rule test**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { matchSiteRule } from '../../../src/extensions/discovery/main/fetch/sites/index.ts'

test('matches MSN site rule for msn article hosts', () => {
  const rule = matchSiteRule(new URL('https://www.msn.com/en-us/news/politics/example/ar-AA123'))
  assert.equal(rule?.id, 'msn')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
node --test tests/search/unit/discovery-site-rules.test.ts
```

Expected: FAIL with missing module/export.

- [ ] **Step 3: Add the site rule interface and registry**

```ts
export interface FetchSiteRule {
  id: string
  matches(url: URL): boolean
  interactionHints?: string[]
  extractMetadata?(html: string): Partial<DiscoveryFetchResponse>
}

export const siteRules = [msnSiteRule, cnnSiteRule]

export function matchSiteRule(url: URL) {
  return siteRules.find(rule => rule.matches(url)) || null
}
```

- [ ] **Step 4: Add the MSN rule**

```ts
function extractProviderName(html: string): string | undefined {
  const match = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)
  return match?.[1]?.trim()
}

function extractOriginalSourceUrl(html: string): string | undefined {
  const match = html.match(/<a[^>]+href=["'](https:\/\/www\.foxnews\.com\/[^"']+)["'][^>]*>Original/i)
  return match?.[1]
}

export const msnSiteRule: FetchSiteRule = {
  id: 'msn',
  matches(url) { return /(^|\\.)msn\\.com$/i.test(url.hostname) },
  interactionHints: ['continue-reading'],
  extractMetadata(html) {
    return {
      publisher: extractProviderName(html),
      original_source_url: extractOriginalSourceUrl(html),
    }
  },
}
```

- [ ] **Step 5: Add the CNN rule for verification hints**

```ts
export const cnnSiteRule: FetchSiteRule = {
  id: 'cnn',
  matches(url) { return /(^|\\.)cnn\\.com$/i.test(url.hostname) },
  interactionHints: [],
}
```

- [ ] **Step 6: Run the site-rule test**

Run:

```bash
node --test tests/search/unit/discovery-site-rules.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/extensions/discovery/main/fetch/sites/index.ts src/extensions/discovery/main/fetch/sites/msn.ts src/extensions/discovery/main/fetch/sites/cnn.ts src/extensions/discovery/main/fetch/extractor.ts src/extensions/discovery/main/fetch/orchestrator.ts tests/search/unit/discovery-site-rules.test.ts
git commit -m "feat: add fetch site rule registry"
```

---

## Task 7: Expose intelligent fetch metadata in the Discovery UI

**Files:**
- Create: `src/extensions/discovery/renderer/components/FetchActionsLog.tsx`
- Create: `src/extensions/discovery/renderer/components/FetchQualityBadge.tsx`
- Create: `src/extensions/discovery/renderer/components/FetchSourceSummary.tsx`
- Modify: `src/renderer/src/pages/Search.tsx`
- Test: `tests/renderer/discovery-page.test.mjs`

- [ ] **Step 1: Extend the renderer test**

```js
test('discovery fetch panel shows actions, quality, and original source metadata', () => {
  const source = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')
  assert.match(source, /actions_taken/)
  assert.match(source, /original_source_url/)
  assert.match(source, /quality/)
  assert.match(source, /openVerificationWindow/)
  assert.doesNotMatch(source, /openExternal\?\.\(captchaNotice\.verify_url!\)/)
})
```

- [ ] **Step 2: Run the renderer test to verify it fails**

Run:

```bash
node --test tests/renderer/discovery-page.test.mjs
```

Expected: FAIL because the page does not yet render the new fields.

- [ ] **Step 3: Add the UI components**

```tsx
export function FetchActionsLog({ actions }: { actions?: string[] }) {
  if (!actions?.length) return null
  return <ul>{actions.map(action => <li key={action}>{action}</li>)}</ul>
}
```

```tsx
export function FetchSourceSummary({ publisher, originalSourceUrl }: { publisher?: string; originalSourceUrl?: string }) {
  return (
    <div>
      {publisher ? <div>{publisher}</div> : null}
      {originalSourceUrl ? <a href={originalSourceUrl}>{originalSourceUrl}</a> : null}
    </div>
  )
}
```

- [ ] **Step 4: Render the new response fields in the Fetch tab and auto-open in-app verification**

```tsx
useEffect(() => {
  if (tab !== 'fetch' || captchaNotice?.reason !== 'captcha_required') return
  void window.electronAPI?.app?.openVerificationWindow?.({
    url: captchaNotice.verify_url,
    partition: captchaNotice.verify_partition,
    proxyMode: captchaNotice.verify_proxy_mode,
  })
}, [tab, captchaNotice])

<FetchSourceSummary
  publisher={fetchResult.publisher}
  originalSourceUrl={fetchResult.original_source_url}
/>
<FetchQualityBadge quality={fetchResult.quality} />
<FetchActionsLog actions={fetchResult.actions_taken} />
```

- [ ] **Step 5: Run the renderer test**

Run:

```bash
node --test tests/renderer/discovery-page.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/extensions/discovery/renderer/components/FetchActionsLog.tsx src/extensions/discovery/renderer/components/FetchQualityBadge.tsx src/extensions/discovery/renderer/components/FetchSourceSummary.tsx src/renderer/src/pages/Search.tsx tests/renderer/discovery-page.test.mjs
git commit -m "feat: show intelligent fetch metadata in discovery"
```

---

## Task 8: Add live regression coverage and release gate

**Files:**
- Modify: `tests/e2e/search_api_e2e.js`
- Modify: `tests/e2e/search_page_driver.js`
- Modify: `tests/e2e/search_page_e2e.js`
- Modify: `docs/search-e2e-acceptance.md`

- [ ] **Step 1: Extend the API E2E to cover fetch success, source attribution, verification, and logs**

```js
const docsFetchPayload = {
  url: 'https://www.electronjs.org/docs/latest/api/browser-window',
  mode: 'readable',
  format: 'markdown',
  render: 'auto',
  proxyMode: 'system',
  timeoutMs: 45000,
  maxChars: 12000,
  includeLinks: true,
  includeImages: false,
}

const msnFetchPayload = {
  url: 'https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp',
  mode: 'readable',
  format: 'markdown',
  render: 'auto',
  proxyMode: 'system',
  timeoutMs: 45000,
  maxChars: 12000,
  includeLinks: true,
  includeImages: false,
}

const verificationFetchPayload = {
  url: process.env.SEARCH_FETCH_VERIFY_URL || 'https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel',
  mode: 'readable',
  format: 'markdown',
  render: 'auto',
  proxyMode: 'system',
  timeoutMs: 45000,
  maxChars: 12000,
  includeLinks: true,
  includeImages: false,
}
```

```js
const docsFetchRes = await fetch(`${base}/v1/ext/fetch`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(docsFetchPayload),
})
const docsFetchBody = await docsFetchRes.json()
assert.equal(docsFetchRes.status, 200)
assert.equal(docsFetchBody.ok, true)
assert.ok((docsFetchBody.markdown || docsFetchBody.text || '').length > 500)

const msnFetchRes = await fetch(`${base}/v1/ext/fetch`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(msnFetchPayload),
})
const msnFetchBody = await msnFetchRes.json()
assert.equal(msnFetchRes.status, 200)
assert.equal(msnFetchBody.ok, true)
assert.equal(msnFetchBody.fetch_method, 'browser')
assert.ok(msnFetchBody.publisher, 'MSN regression result missing publisher')
assert.ok(msnFetchBody.original_source_url, 'MSN regression result missing original source URL')
assert.ok((msnFetchBody.actions_taken || []).includes('fallback:browser'))

const verificationRes = await fetch(`${base}/v1/ext/fetch`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(verificationFetchPayload),
})
const verificationBody = await verificationRes.json()
assert.equal(verificationRes.status, 200)
assert.equal(verificationBody.reason, 'captcha_required')
assert.equal(verificationBody.engine, 'fetch')
assert.equal(verificationBody.action, 'read')
assert.ok(verificationBody.verify_partition)
assert.ok(verificationBody.verify_proxy_mode)

const logsRes = await fetch(`${base}/v1/search/logs/recent?limit=20`)
const logsBody = await logsRes.json()
const fetchLog = (logsBody.logs || []).find((entry) =>
  entry.path === '/v1/ext/fetch'
  && String(entry.details?.discovery?.url || '').includes('msn.com/en-us/news/politics/george-conway')
)
assert.ok(fetchLog, 'Missing /v1/ext/fetch log entry')
assert.equal(fetchLog.details.discovery.selectedRenderStrategy, 'auto')
assert.equal(fetchLog.details.discovery.finalFetchMethod, 'browser')
assert.ok(Array.isArray(fetchLog.details.discovery.actionsTaken))
assert.equal(fetchLog.details.discovery.originalSourceDetected, true)
assert.ok(typeof fetchLog.details.discovery.qualityScore === 'number')
```

- [ ] **Step 2: Extend the page driver to support fetch success and fetch-captcha branches**

```js
const expectCaptcha = process.env.SEARCH_PAGE_E2E_EXPECT_CAPTCHA === '1'
const expectFetchMethod = process.env.SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD || ''

if (mode === 'fetch') {
  await clickTab('Fetch')
  await clickLastByText('button', 'Fetch')

    const fetchState = await waitFor(() => {
      const error = document.querySelector('.text-destructive')?.textContent?.trim()
      if (error) throw new Error('Page Fetch failed: ' + error)

      const text = Array.from(document.querySelectorAll('body *')).map(textOf).join('\n')
      const browserViewText = Array.from(document.querySelectorAll('aside *')).map(textOf).join('\n')
      if (!browserViewText.includes('Browser View') || !browserViewText.includes('Proxy mode')) {
        throw new Error('Fetch Browser View panel is missing required fields')
      }
      const hasCaptcha = text.includes('Human verification required')
        || text.includes('Open Verification Window')
      const hasResult = text.includes('Method:') && text.includes('Content-Type:') && Boolean(document.querySelector('pre'))
      return hasCaptcha ? 'captcha' : hasResult ? 'result' : ''
    }, 'No Fetch result or captcha state rendered: ' + pageSnapshot(), 180000)

  if (fetchState === 'captcha') {
    return {
      rendererUrl: location.href,
      query: fetchUrl,
      engine,
      action,
      mode,
      captcha: {
        reason: 'captcha_required',
        hasOpenVerificationWindow: pageSnapshot().includes('Open Verification Window'),
      },
      browserViewText: Array.from(document.querySelectorAll('aside *')).map(textOf).join('\n'),
    }
  }

  const fetchTitle = Array.from(document.querySelectorAll('div.text-base.font-medium')).map(textOf)
    .find((value) => value && value !== 'Fetch Result' && value !== 'AI Answer' && value !== 'Search') || ''
  const methodText = Array.from(document.querySelectorAll('body *')).map(textOf)
    .find((value) => value.startsWith('Method:')) || ''
  const previewText = document.querySelector('pre')?.textContent || ''

  return {
    rendererUrl: location.href,
    query: fetchUrl,
    engine,
    action,
    mode,
    fetchMethod: methodText.replace('Method:', '').trim().toLowerCase(),
    markdownLength: previewText.length,
    top: {
      title: fetchTitle,
      url: fetchUrl,
      snippet: pageSnapshot().slice(0, 500),
    },
    browserViewText: Array.from(document.querySelectorAll('aside *')).map(textOf).join('\n'),
  }
}
```

- [ ] **Step 3: Extend the page wrapper to assert both fetch result and fetch verification cases**

```js
const expectCaptcha = process.env.SEARCH_PAGE_E2E_EXPECT_CAPTCHA === '1'
const expectFetchMethod = process.env.SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD || ''

if (summary.mode === 'fetch') {
  if (summary.captcha) {
    assert.equal(summary.captcha.reason, 'captcha_required')
    assert.equal(expectCaptcha, true, 'Did not expect fetch captcha state')
    assert.equal(summary.captcha.hasOpenVerificationWindow, true, 'Fetch captcha state did not expose in-app verification UI')
    assert.match(summary.browserViewText || '', /Engine:\s*fetch/i)
    assert.match(summary.browserViewText || '', /Action:\s*read/i)
  } else {
    assert.equal(expectCaptcha, false, 'Expected fetch captcha state but received a result')
    assert.ok(summary.top?.url, 'Page Fetch summary has no target URL')
    assert.ok(summary.markdownLength > 200, 'Page Fetch rendered too little content')
    assert.match(summary.browserViewText || '', /Engine:\s*fetch/i)
    assert.match(summary.browserViewText || '', /Action:\s*read/i)
    if (expectFetchMethod) {
      assert.equal(summary.fetchMethod, expectFetchMethod)
    }
  }
}
```

- [ ] **Step 4: Run the full local verification suite**

Run:

```bash
node --test tests/search/unit/captcha-envelope.test.ts
node --test tests/search/unit/discovery-browser-snapshot.test.ts
node --test tests/search/unit/discovery-fetch-request.test.ts
node --test tests/search/unit/discovery-fetch-extractor.test.ts
node --test tests/search/unit/discovery-fetch-interaction.test.ts
node --test tests/search/unit/discovery-fetch-quality.test.ts
node --test tests/search/unit/discovery-site-rules.test.ts
node --test tests/search/unit/discovery-fetch-service-source.test.mjs
node --test tests/renderer/discovery-page.test.mjs
npm run build
npm run e2e:search:page
npm run e2e:search:page:ai
```

Expected: all PASS.

- [ ] **Step 5: Run live fetch verification against real app URLs**

Run:

```bash
CHAT2API_BASE_URL="${CHAT2API_BASE_URL:-http://127.0.0.1:8081}"
curl --fail-with-body -sS \
  -H 'content-type: application/json' \
  -d '{"url":"https://www.electronjs.org/docs/latest/api/browser-window","mode":"readable","format":"markdown","render":"auto","proxyMode":"system","timeoutMs":45000,"maxChars":12000,"includeLinks":true,"includeImages":false}' \
  "$CHAT2API_BASE_URL/v1/ext/fetch"
curl --fail-with-body -sS \
  -H 'content-type: application/json' \
  -d '{"url":"https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp","mode":"readable","format":"markdown","render":"auto","proxyMode":"system","timeoutMs":45000,"maxChars":12000,"includeLinks":true,"includeImages":false}' \
  "$CHAT2API_BASE_URL/v1/ext/fetch"
curl --fail-with-body -sS \
  -H 'content-type: application/json' \
  -d '{"url":"https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel","mode":"readable","format":"markdown","render":"auto","proxyMode":"system","timeoutMs":45000,"maxChars":12000,"includeLinks":true,"includeImages":false}' \
  "$CHAT2API_BASE_URL/v1/ext/fetch"
SEARCH_E2E_BASE_URL="$CHAT2API_BASE_URL" node tests/e2e/search_api_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.electronjs.org/docs/latest/api/browser-window' SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD=http node tests/e2e/search_page_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp' SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD=browser node tests/e2e/search_page_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel' SEARCH_PAGE_E2E_EXPECT_CAPTCHA=1 node tests/e2e/search_page_e2e.js
```

Expected:

- docs page returns a usable markdown extraction through HTTP or browser without timeout
- MSN URL returns real article markdown with `publisher`, `original_source_url`, `actions_taken`, and `quality`
- CNN verification page returns a structured captcha response and exposes in-app verification UI

- [ ] **Step 6: Commit**

```bash
git add tests/e2e/search_api_e2e.js tests/e2e/search_page_driver.js tests/e2e/search_page_e2e.js docs/search-e2e-acceptance.md
git commit -m "test: add intelligent fetch live regression coverage"
```

---

## Full E2E Acceptance Matrix

### API acceptance

1. `POST /v1/ext/fetch` on `https://www.electronjs.org/docs/latest/api/browser-window` returns:
   - `ok: true`
   - `title` populated
   - `markdown` or `text` longer than 500 characters
   - `fetch_method: "http"` unless quality escalation chooses browser
2. `POST /v1/ext/fetch` on the exact MSN regression URL returns:
   - `ok: true`
   - `fetch_method: "browser"`
   - `title` populated
   - `excerpt` longer than 100 characters
   - `markdown` longer than 500 characters
   - `links.length > 0`
   - `publisher` populated
   - `original_source_url` populated
   - `actions_taken` includes `fallback:browser`
   - `quality.score >= 0.6`
3. `POST /v1/ext/fetch` on `https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel` returns:
   - `reason: "captcha_required"`
   - `engine: "fetch"`
   - `action: "read"`
   - `verify_partition`
   - `verify_proxy_mode`
4. `GET /v1/search/logs/recent?limit=20` contains a `/v1/ext/fetch` entry whose `details.discovery` object includes:
   - `url`
   - `selectedRenderStrategy`
   - `finalFetchMethod`
   - `actionsTaken`
   - `verificationDetected`
   - `originalSourceDetected`
   - `qualityScore`

### UI acceptance

1. Discovery `Fetch` tab displays:
   - title
   - fetch method
   - source summary
   - markdown/text preview
   - actions taken
   - quality badge
2. A fetch captcha response auto-opens the in-app verification window and still leaves the `Open Verification Window` control visible.
3. The page continues using the current Electron browser context rather than external browser state.

### Logging acceptance

Every successful or verification-blocked fetch request logs:

- request URL
- selected render strategy
- final fetch method
- interaction actions taken
- verification detection
- original source detection
- quality score

---

## Final Release Gate

This work is not complete until all of the following are true:

```bash
node --test tests/search/unit/captcha-envelope.test.ts
node --test tests/search/unit/discovery-browser-snapshot.test.ts
node --test tests/search/unit/discovery-fetch-request.test.ts
node --test tests/search/unit/discovery-fetch-extractor.test.ts
node --test tests/search/unit/discovery-fetch-interaction.test.ts
node --test tests/search/unit/discovery-fetch-quality.test.ts
node --test tests/search/unit/discovery-site-rules.test.ts
node --test tests/search/unit/discovery-fetch-service-source.test.mjs
node --test tests/renderer/discovery-page.test.mjs
npm run build
npm run e2e:search:page
npm run e2e:search:page:ai
SEARCH_E2E_BASE_URL='http://127.0.0.1:8081' node tests/e2e/search_api_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.electronjs.org/docs/latest/api/browser-window' SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD=http node tests/e2e/search_page_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp' SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD=browser node tests/e2e/search_page_e2e.js
SEARCH_PAGE_E2E_MODE=fetch SEARCH_PAGE_E2E_FETCH_URL='https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel' SEARCH_PAGE_E2E_EXPECT_CAPTCHA=1 node tests/e2e/search_page_e2e.js
```

Plus one manual verification on a fresh Electron restart:

1. open Discovery `Fetch`
2. submit the MSN regression URL
3. confirm real article content renders
4. submit the CNN verification URL and confirm the Electron verification window opens automatically
5. confirm no system browser opens during verification flows

---

## Execution Recommendation

Execute the tasks in order. Task 1 through Task 5 build the intelligent fetch core. Task 6 adds stable site-specific behavior. Task 7 exposes the new information to humans. Task 8 closes the release gate with live regression coverage.

Do not skip directly to site-specific hacks in `service.ts`. The plan is explicitly structured to avoid another round of monolithic fetch logic.

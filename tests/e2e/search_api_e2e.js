#!/usr/bin/env node

const assert = require('node:assert/strict')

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
]

const NEWS_QUERIES = [
  'TypeScript news',
  'JavaScript framework news',
  'Node.js release news',
  'React framework news',
  '科技 新闻',
  '人工智能 新闻',
]

function seededRandom(seed) {
  let value = 0
  for (const char of seed) value = (value * 31 + char.charCodeAt(0)) >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 0xffffffff
  }
}

function pick(pool, seed, name) {
  const random = seededRandom(`${seed}:${name}`)
  return pool[Math.floor(random() * pool.length)]
}

function csvEnv(name, fallback) {
  return String(process.env[name] || fallback)
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

function numberEnv(name, fallback) {
  const value = Number(process.env[name])
  return Number.isFinite(value) ? value : fallback
}

function booleanEnv(name, fallback = false) {
  if (!(name in process.env)) return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(process.env[name]).toLowerCase())
}

function parseAllowedStatuses(name, fallback) {
  const raw = process.env[name]
  if (!raw) return fallback
  return raw
    .split(',')
    .map(value => Number(value.trim()))
    .filter(value => Number.isInteger(value))
}

function summarizeTop(body) {
  const top = Array.isArray(body.results) ? body.results[0] : undefined
  if (!top) return undefined
  return {
    title: top.title,
    url: top.url,
    snippet: top.snippet,
  }
}

function previewLength(body) {
  return String(body.markdown || body.text || body.html || '').length
}

function isStructuredSearchCaptcha(body) {
  const message = String(body?.message || '').toLowerCase()
  return body?.reason === 'CAPTCHA'
    || body?.reason === 'captcha_required'
    || body?.code === 'captcha'
    || message.includes('captcha')
    || message.includes('checkcaptchafast')
}

function assertSearchCaptcha(res, body, { routeType, engine, action }) {
  const allowedStatuses = parseAllowedStatuses('SEARCH_E2E_SEARCH_CAPTCHA_STATUSES', [200, 409, 503])
  assert.ok(
    allowedStatuses.includes(res.status),
    `${routeType} ${engine} ${action} captcha status ${res.status} not in allowed set ${allowedStatuses.join(',')}`,
  )
  assert.equal(body.reason, 'captcha_required', `${routeType} ${engine} ${action} did not return captcha_required`)
  assert.equal(body.engine, engine, `${routeType} ${engine} ${action} captcha envelope returned wrong engine`)
  assert.equal(body.action, action, `${routeType} ${engine} ${action} captcha envelope returned wrong action`)
  assert.ok(body.verify_url, `${routeType} ${engine} ${action} captcha envelope missing verify_url`)
  assert.ok(body.verify_partition, `${routeType} ${engine} ${action} captcha envelope missing verify_partition`)
  assert.ok(body.verify_proxy_mode, `${routeType} ${engine} ${action} captcha envelope missing verify_proxy_mode`)

  return {
    status: res.status,
    structuredCaptcha: true,
    error: {
      reason: body.reason,
      message: body.message,
    },
    verifyUrl: body.verify_url,
    verifyPartition: body.verify_partition,
    verifyProxyMode: body.verify_proxy_mode,
  }
}

function assertSearchResult(engine, action, result) {
  assert.ok(result.title, `${engine} ${action} returned a result without title`)
  assert.ok(result.url, `${engine} ${action} returned a result without url`)
  assert.ok(result.snippet !== undefined, `${engine} ${action} returned a result without snippet`)
  assert.equal(result.engine, engine, `${engine} ${action} returned a result with wrong engine`)
  assert.ok(Number.isFinite(result.rank), `${engine} ${action} returned a result without rank`)
}

function assertArrayContainsAll(actual, expected, label) {
  for (const item of expected) {
    assert.ok(actual.includes(item), `${label} missing required value "${item}": ${JSON.stringify(actual)}`)
  }
}

async function fetchJson(url, options) {
  const res = await fetch(url, options)
  const text = await res.text()
  let body = {}
  if (text) {
    try {
      body = JSON.parse(text)
    } catch (error) {
      throw new Error(`Expected JSON from ${url}, received: ${text.slice(0, 400)}\n${error}`)
    }
  }
  return { res, body }
}

function assertSearchSuccess(res, body, { routeType, engine, action, query }) {
  assert.equal(res.status, 200, `${routeType} ${engine} ${action} failed: ${JSON.stringify(body)}`)
  assert.equal(body.query?.text, query, `${routeType} ${engine} ${action} returned wrong query`)
  assert.ok(Array.isArray(body.results), `${routeType} ${engine} ${action} returned no results array`)
  assert.ok(body.results.length > 0, `${routeType} ${engine} ${action} returned no results`)
  for (const result of body.results) {
    assertSearchResult(engine, action, result)
  }
}

function assertMegaSearchSuccess(res, body, { routeType, action, query, engines }) {
  assert.equal(res.status, 200, `${routeType} mega ${action} failed: ${JSON.stringify(body)}`)
  assert.equal(body.query?.text, query, `${routeType} mega ${action} returned wrong query`)
  assert.ok(Array.isArray(body.results), `${routeType} mega ${action} returned no results array`)
  assert.ok(body.results.length > 0, `${routeType} mega ${action} returned no results`)
  assert.ok(Array.isArray(body.clusters), `${routeType} mega ${action} returned no clusters array`)
  assert.ok(body.clusters.length > 0, `${routeType} mega ${action} returned no clusters`)

  const engineErrors = Array.isArray(body.meta?.engine_errors) ? body.meta.engine_errors : []
  const nonCaptchaErrors = engineErrors.filter(error => error?.error !== 'captcha')
  assert.deepEqual(nonCaptchaErrors, [], `${routeType} mega ${action} had non-captcha engine errors: ${JSON.stringify(engineErrors)}`)

  for (const engine of engines) {
    const responded = Array.isArray(body.meta?.engines_responded) && body.meta.engines_responded.includes(engine)
    const captchaError = engineErrors.some(error => error?.engine === engine && error?.error === 'captcha')
    assert.ok(
      responded || captchaError,
      `${routeType} mega ${action} missing engine response for ${engine}: ${JSON.stringify(body.meta)}`,
    )
  }
}

function buildFetchPayload(url) {
  return {
    url,
    mode: process.env.SEARCH_E2E_FETCH_MODE || 'readable',
    format: process.env.SEARCH_E2E_FETCH_FORMAT || 'markdown',
    render: process.env.SEARCH_E2E_FETCH_RENDER || 'auto',
    proxyMode: process.env.SEARCH_E2E_FETCH_PROXY_MODE || 'system',
    timeoutMs: numberEnv('SEARCH_E2E_FETCH_TIMEOUT_MS', 45000),
    maxChars: numberEnv('SEARCH_E2E_FETCH_MAX_CHARS', 12000),
    includeLinks: booleanEnv('SEARCH_E2E_FETCH_INCLUDE_LINKS', true),
    includeImages: booleanEnv('SEARCH_E2E_FETCH_INCLUDE_IMAGES', false),
  }
}

function assertFetchSuccess(body, expectation) {
  assert.equal(body.ok, true, `${expectation.label} fetch response was not ok`)
  assert.ok(body.url, `${expectation.label} fetch response missing url`)
  assert.ok(body.final_url, `${expectation.label} fetch response missing final_url`)
  assert.ok(body.title, `${expectation.label} fetch response missing title`)
  assert.ok(body.content_type, `${expectation.label} fetch response missing content_type`)

  const length = previewLength(body)
  assert.ok(
    length >= expectation.minPreviewLength,
    `${expectation.label} fetch preview too short: ${length} < ${expectation.minPreviewLength}`,
  )

  if (expectation.expectedMethod) {
    assert.equal(body.fetch_method, expectation.expectedMethod, `${expectation.label} fetch_method mismatch`)
  } else {
    assert.ok(body.fetch_method, `${expectation.label} fetch response missing fetch_method`)
  }

  if (expectation.expectedFinalUrlIncludes) {
    assert.ok(
      String(body.final_url).includes(expectation.expectedFinalUrlIncludes),
      `${expectation.label} final_url mismatch: ${body.final_url}`,
    )
  }

  if (expectation.minExcerptLength > 0) {
    assert.ok(
      String(body.excerpt || '').length >= expectation.minExcerptLength,
      `${expectation.label} excerpt too short`,
    )
  }

  if (expectation.requirePublisher) {
    assert.ok(body.publisher, `${expectation.label} fetch response missing publisher`)
  }

  if (expectation.requireOriginalSource) {
    assert.ok(body.original_source_url, `${expectation.label} fetch response missing original_source_url`)
  }

  if (expectation.minLinks > 0) {
    assert.ok(Array.isArray(body.links), `${expectation.label} fetch response missing links`)
    assert.ok(body.links.length >= expectation.minLinks, `${expectation.label} fetch response has too few links`)
  }

  if (expectation.expectedActions.length > 0) {
    assert.ok(Array.isArray(body.actions_taken), `${expectation.label} fetch response missing actions_taken`)
    assertArrayContainsAll(body.actions_taken, expectation.expectedActions, `${expectation.label} actions_taken`)
  }

  if (expectation.minQualityScore > 0 || expectation.expectedQualitySignals.length > 0) {
    assert.ok(body.quality && typeof body.quality.score === 'number', `${expectation.label} fetch response missing quality`)
    assert.ok(body.quality.score >= expectation.minQualityScore, `${expectation.label} quality score too low`)
    assert.ok(Array.isArray(body.quality.signals), `${expectation.label} fetch response missing quality.signals`)
    if (expectation.expectedQualitySignals.length > 0) {
      assertArrayContainsAll(body.quality.signals, expectation.expectedQualitySignals, `${expectation.label} quality.signals`)
    }
  }

  return {
    status: 200,
    ok: true,
    fetchMethod: body.fetch_method,
    title: body.title,
    finalUrl: body.final_url,
    contentType: body.content_type,
    excerptLength: String(body.excerpt || '').length,
    previewLength: length,
    publisher: body.publisher || '',
    originalSourceUrl: body.original_source_url || '',
    linksCount: Array.isArray(body.links) ? body.links.length : 0,
    actionsTaken: body.actions_taken || [],
    qualityScore: body.quality?.score ?? null,
    qualitySignals: body.quality?.signals || [],
  }
}

function assertFetchCaptcha(res, body, expectation) {
  assert.ok(
    expectation.allowedStatuses.includes(res.status),
    `${expectation.label} captcha status ${res.status} not in allowed set ${expectation.allowedStatuses.join(',')}`,
  )
  assert.equal(body.reason, 'captcha_required', `${expectation.label} did not return captcha_required`)
  assert.equal(body.engine, 'fetch', `${expectation.label} captcha envelope missing engine=fetch`)
  assert.equal(body.action, 'read', `${expectation.label} captcha envelope missing action=read`)
  assert.ok(body.message, `${expectation.label} captcha envelope missing message`)
  assert.ok(body.verify_url, `${expectation.label} captcha envelope missing verify_url`)
  assert.ok(body.verify_partition, `${expectation.label} captcha envelope missing verify_partition`)
  assert.ok(body.verify_proxy_mode, `${expectation.label} captcha envelope missing verify_proxy_mode`)

  if (expectation.expectedVerifyPartition) {
    assert.ok(
      String(body.verify_partition).includes(expectation.expectedVerifyPartition),
      `${expectation.label} verify_partition mismatch: ${body.verify_partition}`,
    )
  }

  if (expectation.expectedVerifyProxyMode) {
    assert.equal(
      body.verify_proxy_mode,
      expectation.expectedVerifyProxyMode,
      `${expectation.label} verify_proxy_mode mismatch`,
    )
  }

  return {
    status: res.status,
    reason: body.reason,
    message: body.message,
    verifyUrl: body.verify_url,
    verifyPartition: body.verify_partition,
    verifyProxyMode: body.verify_proxy_mode,
  }
}

async function main() {
  const base = process.env.SEARCH_E2E_BASE_URL || 'http://127.0.0.1:8080'
  const seed = process.env.SEARCH_E2E_SEED || String(Date.now())
  const actions = csvEnv('SEARCH_E2E_ACTIONS', 'search,news')
  const routeTypes = csvEnv('SEARCH_E2E_ROUTE_TYPES', 'ext,compat')
  const engines = csvEnv('SEARCH_E2E_ENGINES', 'bing,baidu,duckduckgo')
  const fetchScenarios = csvEnv('SEARCH_E2E_FETCH_SCENARIOS', 'docs,browser,verify')
  const queries = {
    search: process.env.SEARCH_E2E_WEB_QUERY || pick(WEB_QUERIES, seed, 'api:web'),
    news: process.env.SEARCH_E2E_NEWS_QUERY || pick(NEWS_QUERIES, seed, 'api:news'),
  }

  const summary = {
    seed,
    base,
    routeTypes,
    actions,
    queries,
    searchResults: [],
    megaResults: [],
    fetchResults: {},
    logCheck: null,
  }

  console.log(JSON.stringify({ seed, base, routeTypes, actions, queries, engines, fetchScenarios }, null, 2))

  for (const action of actions) {
    const query = queries[action] || queries.search
    for (const routeType of routeTypes) {
      const prefix = routeType === 'ext' ? '/v1/ext/search' : '/v1/search'
      for (const engine of engines) {
        const url = `${base}${prefix}/${engine}/${action}?text=${encodeURIComponent(query)}&limit=5`
        const { res, body } = await fetchJson(url)
        if (isStructuredSearchCaptcha(body)) {
          summary.searchResults.push({
            routeType,
            engine,
            action,
            ...assertSearchCaptcha(res, body, { routeType, engine, action }),
          })
          continue
        }
        assertSearchSuccess(res, body, { routeType, engine, action, query })
        summary.searchResults.push({
          routeType,
          engine,
          action,
          status: res.status,
          count: body.results.length,
          top: summarizeTop(body),
        })
      }

      const megaUrl = `${base}${prefix}/mega/${action}?text=${encodeURIComponent(query)}&engines=${engines.join(',')}&mode=balanced&dedupe=true&merge=true&limit=5`
      const { res: megaRes, body: megaBody } = await fetchJson(megaUrl)
      assertMegaSearchSuccess(megaRes, megaBody, { routeType, action, query, engines })
      summary.megaResults.push({
        routeType,
        action,
        status: megaRes.status,
        count: megaBody.results.length,
        clusters: megaBody.clusters.length,
        top: summarizeTop(megaBody),
      })
    }
  }

  if (fetchScenarios.includes('docs')) {
    const payload = buildFetchPayload(
      process.env.SEARCH_E2E_FETCH_DOCS_URL || 'https://www.electronjs.org/docs/latest/api/browser-window',
    )
    const { res, body } = await fetchJson(`${base}/v1/ext/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    assert.equal(res.status, 200, `docs fetch failed: ${JSON.stringify(body)}`)
    summary.fetchResults.docs = assertFetchSuccess(body, {
      label: 'docs',
      expectedMethod: process.env.SEARCH_E2E_FETCH_DOCS_EXPECT_METHOD || '',
      expectedFinalUrlIncludes: process.env.SEARCH_E2E_FETCH_DOCS_EXPECT_FINAL_URL_INCLUDES || '',
      minPreviewLength: numberEnv('SEARCH_E2E_FETCH_DOCS_MIN_PREVIEW_LENGTH', 500),
      minExcerptLength: numberEnv('SEARCH_E2E_FETCH_DOCS_MIN_EXCERPT_LENGTH', 0),
      minLinks: numberEnv('SEARCH_E2E_FETCH_DOCS_MIN_LINKS', 0),
      requirePublisher: booleanEnv('SEARCH_E2E_FETCH_DOCS_REQUIRE_PUBLISHER', false),
      requireOriginalSource: booleanEnv('SEARCH_E2E_FETCH_DOCS_REQUIRE_ORIGINAL_SOURCE', false),
      expectedActions: csvEnv('SEARCH_E2E_FETCH_DOCS_EXPECT_ACTIONS', ''),
      minQualityScore: numberEnv('SEARCH_E2E_FETCH_DOCS_MIN_QUALITY_SCORE', 0),
      expectedQualitySignals: csvEnv('SEARCH_E2E_FETCH_DOCS_EXPECT_QUALITY_SIGNALS', ''),
    })
  }

  if (fetchScenarios.includes('browser')) {
    const payload = buildFetchPayload(
      process.env.SEARCH_E2E_FETCH_BROWSER_URL || 'https://www.msn.com/en-us/news/politics/george-conway-vows-to-put-trump-away-for-good-in-bid-for-congress/ar-AA25GT6Z?ocid=BingNewsVerp',
    )
    const { res, body } = await fetchJson(`${base}/v1/ext/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    assert.equal(res.status, 200, `browser fallback fetch failed: ${JSON.stringify(body)}`)
    summary.fetchResults.browser = assertFetchSuccess(body, {
      label: 'browser fallback',
      expectedMethod: process.env.SEARCH_E2E_FETCH_BROWSER_EXPECT_METHOD || 'browser',
      expectedFinalUrlIncludes: process.env.SEARCH_E2E_FETCH_BROWSER_EXPECT_FINAL_URL_INCLUDES || '',
      minPreviewLength: numberEnv('SEARCH_E2E_FETCH_BROWSER_MIN_PREVIEW_LENGTH', 500),
      minExcerptLength: numberEnv('SEARCH_E2E_FETCH_BROWSER_MIN_EXCERPT_LENGTH', 100),
      minLinks: numberEnv('SEARCH_E2E_FETCH_BROWSER_MIN_LINKS', 1),
      requirePublisher: booleanEnv('SEARCH_E2E_FETCH_BROWSER_REQUIRE_PUBLISHER', true),
      requireOriginalSource: booleanEnv('SEARCH_E2E_FETCH_BROWSER_REQUIRE_ORIGINAL_SOURCE', true),
      expectedActions: csvEnv('SEARCH_E2E_FETCH_BROWSER_EXPECT_ACTIONS', 'fallback:browser'),
      minQualityScore: numberEnv('SEARCH_E2E_FETCH_BROWSER_MIN_QUALITY_SCORE', 0.6),
      expectedQualitySignals: csvEnv('SEARCH_E2E_FETCH_BROWSER_EXPECT_QUALITY_SIGNALS', ''),
    })
  }

  if (fetchScenarios.includes('verify')) {
    const payload = buildFetchPayload(
      process.env.SEARCH_E2E_FETCH_VERIFY_URL || 'https://www.cnn.com/2026/06/14/world/live-news/iran-war-trump-israel',
    )
    const { res, body } = await fetchJson(`${base}/v1/ext/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    summary.fetchResults.verify = assertFetchCaptcha(res, body, {
      label: 'verification',
      allowedStatuses: parseAllowedStatuses('SEARCH_E2E_FETCH_VERIFY_STATUSES', [200, 409]),
      expectedVerifyPartition: process.env.SEARCH_E2E_FETCH_VERIFY_EXPECT_PARTITION || '',
      expectedVerifyProxyMode: process.env.SEARCH_E2E_FETCH_VERIFY_EXPECT_PROXY_MODE || 'system',
    })
  }

  if (booleanEnv('SEARCH_E2E_REQUIRE_FETCH_LOG', false)) {
    const limit = numberEnv('SEARCH_E2E_FETCH_LOG_LIMIT', 50)
    const { res, body } = await fetchJson(`${base}/v1/search/logs/recent?limit=${limit}`)
    assert.equal(res.status, 200, `log query failed: ${JSON.stringify(body)}`)
    assert.ok(Array.isArray(body.logs), 'recent logs response missing logs array')
    const fetchLog = body.logs.find((entry) => {
      const path = entry?.path || entry?.url
      return path === '/v1/ext/fetch'
    })
    assert.ok(fetchLog, 'Missing /v1/ext/fetch log entry in recent logs')
    assert.ok(fetchLog.details?.discovery, 'Fetch log entry missing details.discovery')
    assert.ok(fetchLog.details.discovery.url, 'Fetch log entry missing discovery.url')
    assert.ok(fetchLog.details.discovery.selectedRenderStrategy, 'Fetch log entry missing selectedRenderStrategy')
    assert.ok(fetchLog.details.discovery.finalFetchMethod, 'Fetch log entry missing finalFetchMethod')
    assert.ok(Array.isArray(fetchLog.details.discovery.actionsTaken), 'Fetch log entry missing actionsTaken')
    assert.ok(
      typeof fetchLog.details.discovery.verificationDetected === 'boolean',
      'Fetch log entry missing verificationDetected',
    )
    assert.ok(
      typeof fetchLog.details.discovery.originalSourceDetected === 'boolean',
      'Fetch log entry missing originalSourceDetected',
    )
    assert.ok(
      typeof fetchLog.details.discovery.qualityScore === 'number',
      'Fetch log entry missing qualityScore',
    )

    summary.logCheck = {
      status: res.status,
      path: fetchLog.path || fetchLog.url,
      selectedRenderStrategy: fetchLog.details.discovery.selectedRenderStrategy,
      finalFetchMethod: fetchLog.details.discovery.finalFetchMethod,
      actionsTaken: fetchLog.details.discovery.actionsTaken,
      verificationDetected: fetchLog.details.discovery.verificationDetected,
      originalSourceDetected: fetchLog.details.discovery.originalSourceDetected,
      qualityScore: fetchLog.details.discovery.qualityScore,
    }
  }

  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

#!/usr/bin/env node

const { spawn } = require('node:child_process')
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
  'Bing search API alternatives',
  'DuckDuckGo privacy search',
]

const NEWS_QUERIES = [
  'TypeScript news',
  'Microsoft developer news',
  'JavaScript framework news',
  'Node.js release news',
  'React framework news',
  '科技 新闻',
  '人工智能 新闻',
  '开源 技术 新闻',
  '前端 技术 新闻',
  '软件 开发 新闻',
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

async function waitForJson(url, timeoutMs) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return await res.json()
      lastError = new Error(`${url} returned HTTP ${res.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw lastError || new Error(`Timed out waiting for ${url}`)
}

async function fetchJson(url) {
  const res = await fetch(url)
  const body = await res.json().catch(() => ({}))
  return { res, body }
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

function getRequestTotal(stats) {
  return Number(stats?.requests?.total || 0)
}

function assertValidResult(engine, action, result) {
  assert.ok(result.title, `${engine} ${action} returned a result without title`)
  assert.ok(result.url, `${engine} ${action} returned a result without url`)
  assert.ok(result.snippet !== undefined, `${engine} ${action} returned a result without snippet`)
  assert.equal(result.engine, engine, `${engine} ${action} returned a result with wrong engine`)
  assert.ok(Number.isFinite(result.rank), `${engine} ${action} returned a result without rank`)
  assert.ok(result.type, `${engine} ${action} returned a result without type`)

  if (engine === 'duckduckgo') {
    const parsed = new URL(result.url)
    const host = parsed.hostname.toLowerCase()
    const title = String(result.title).toLowerCase()
    const text = `${result.title} ${result.snippet}`.toLowerCase()
    assert.ok(host !== 'duckduckgo.com' && !host.endsWith('.duckduckgo.com'), `${engine} ${action} returned DuckDuckGo internal URL: ${result.url}`)
    assert.ok(!title.includes('仅包含此网站的结果'), `${engine} ${action} returned site-only prompt card`)
    assert.ok(!title.includes('only include results for this site'), `${engine} ${action} returned site-only prompt card`)
    assert.ok(!text.includes('举报广告') && !text.includes('report ad'), `${engine} ${action} returned an ad/report card`)
    if (action === 'news') {
      assert.ok(title.length > 8, `${engine} ${action} returned a non-article title: ${result.title}`)
      assert.ok(!['美国', '不限地区', '不限时间', '适中'].includes(result.title), `${engine} ${action} returned a filter label as title: ${result.title}`)
    }
  }
}

function isStructuredCaptcha(body) {
  return body?.reason === 'CAPTCHA' ||
    body?.code === 'captcha' ||
    String(body?.message || '').toLowerCase().includes('captcha') ||
    String(body?.message || '').toLowerCase().includes('checkcaptchafast')
}

function terminate(child) {
  if (!child || child.killed) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' })
    } else {
      process.kill(-child.pid, 'SIGTERM')
    }
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {}
  }
}

async function main() {
  const port = Number(process.env.SEARCH_DEV_E2E_PORT || 8080)
  const host = process.env.SEARCH_DEV_E2E_HOST || '127.0.0.1'
  const base = `http://${host}:${port}`
  const seed = process.env.SEARCH_E2E_SEED || String(Date.now())
  const actions = (process.env.SEARCH_DEV_E2E_ACTIONS || 'search,news').split(',').map(s => s.trim()).filter(Boolean)
  const engines = (process.env.SEARCH_DEV_E2E_ENGINES || 'bing,baidu,duckduckgo,google,yandex,ecosia').split(',').map(s => s.trim()).filter(Boolean)
  const timeoutMs = Number(process.env.SEARCH_DEV_E2E_TIMEOUT_MS || 180000)
  const queries = Object.fromEntries(actions.map(action => [
    action,
    action === 'news'
      ? process.env.SEARCH_E2E_NEWS_QUERY || pick(NEWS_QUERIES, seed, `dev:${action}`)
      : process.env.SEARCH_E2E_WEB_QUERY || pick(WEB_QUERIES, seed, `dev:${action}`),
  ]))

  console.log(JSON.stringify({ seed, actions, queries, engines, base }, null, 2))

  const child = spawn('npm', ['run', 'dev'], {
    cwd: process.cwd(),
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      SEARCH_E2E_AUTOSTART_PROXY: '1',
      SEARCH_E2E_PROXY_HOST: host,
      SEARCH_E2E_PROXY_PORT: String(port),
      SEARCH_BROWSER_VIEW: process.env.SEARCH_BROWSER_VIEW || 'hidden',
      SEARCH_BROWSER_TIMEOUT_MS: process.env.SEARCH_BROWSER_TIMEOUT_MS || '60000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  child.stdout.on('data', chunk => process.stdout.write(`[dev] ${chunk}`))
  child.stderr.on('data', chunk => process.stderr.write(`[dev] ${chunk}`))

  try {
    const health = await waitForJson(`${base}/health`, timeoutMs)
    assert.equal(health.status, 'running', `Proxy did not report running: ${JSON.stringify(health)}`)

    const enginesResponse = await waitForJson(`${base}/v1/search/mega/engines`, 30000)
    assert.ok(Array.isArray(enginesResponse.engines), 'Engine list response is malformed')
    const supportedActionsByEngine = Object.fromEntries(enginesResponse.engines.map(engine => [engine.id, engine.supported_actions || []]))
    for (const engine of engines) {
      const engineConfig = enginesResponse.engines.find(item => item.id === engine)
      assert.ok(engineConfig, `Required search engine is not registered: ${engine}`)
      assert.equal(engineConfig.enabled, true, `Required search provider is disabled: ${engine}`)
      assert.ok(engineConfig.provider_id, `Required search engine has no provider mapping: ${engine}`)
      assert.ok(engineConfig.config?.proxyMode, `Required search engine has no provider proxy config: ${engine}`)
    }

    const initialStats = await waitForJson(`${base}/v1/search/stats`, 30000)
    const initialLogs = await waitForJson(`${base}/v1/search/logs/recent?limit=5`, 30000)
    const initialBrowserView = await waitForJson(`${base}/v1/search/browser-view/status`, 30000)
    const summary = {
      seed,
      base,
      actions,
      queries,
      engines,
      results: [],
      mega: [],
      browserViewInitial: initialBrowserView,
      browserViewFinal: undefined,
      stats: {
        before: initialStats.requests,
        after: undefined,
      },
      logs: {
        before: initialLogs.total,
        after: undefined,
        recent: [],
      },
    }

    for (const action of actions) {
      const query = queries[action]
      const actionEngines = engines.filter(engine => supportedActionsByEngine[engine]?.includes(action))
      assert.ok(actionEngines.length > 0, `No requested engines support action ${action}`)

      for (const engine of actionEngines) {
        const url = `${base}/v1/search/${engine}/${action}?text=${encodeURIComponent(query)}&limit=3`
        const { res, body } = await fetchJson(url)
        if (res.status === 503 && isStructuredCaptcha(body)) {
          summary.results.push({
            engine,
            action,
            status: res.status,
            count: 0,
            structuredCaptcha: true,
            error: {
              reason: body.reason,
              message: body.message,
            },
          })
          continue
        }
        assert.equal(res.status, 200, `${engine} ${action} real search failed: ${JSON.stringify(body)}`)
        assert.equal(body.query.text, query)
        assert.ok(body.query.engines_requested?.includes(engine), `${engine} ${action} response did not include requested engine`)
        assert.ok(Array.isArray(body.results), `${engine} ${action} did not return a results array`)
        assert.ok(body.results.length > 0, `${engine} ${action} returned no real results for query "${query}"`)
        for (const result of body.results) {
          assertValidResult(engine, action, result)
        }
        summary.results.push({
          engine,
          action,
          status: res.status,
          count: body.results.length,
          top: summarizeTop(body),
        })
      }

      const megaUrl = `${base}/v1/search/mega/${action}?text=${encodeURIComponent(query)}&engines=${actionEngines.join(',')}&mode=balanced&dedupe=true&merge=true&limit=3`
      const { res: megaRes, body: megaBody } = await fetchJson(megaUrl)
      assert.equal(megaRes.status, 200, `mega ${action} real search failed: ${JSON.stringify(megaBody)}`)
      assert.ok(Array.isArray(megaBody.results), `mega ${action} response missing results`)
      assert.ok(megaBody.results.length > 0, `mega ${action} returned no real results`)
      assert.ok(Array.isArray(megaBody.clusters), `mega ${action} response missing clusters`)
      assert.ok(megaBody.clusters.length > 0, `mega ${action} returned no clusters`)
      for (const engine of actionEngines) {
        const engineError = megaBody.meta?.engine_errors?.find(error => error.engine === engine)
        assert.ok(
          megaBody.meta?.engines_responded?.includes(engine) || engineError?.error === 'captcha',
          `mega ${action} did not get a response from required engine ${engine}: ${JSON.stringify(megaBody.meta)}`
        )
      }
      const nonCaptchaErrors = (megaBody.meta?.engine_errors || []).filter(error => error.error !== 'captcha')
      assert.deepEqual(nonCaptchaErrors, [], `mega ${action} had non-captcha failed engines: ${JSON.stringify(megaBody.meta?.engine_errors)}`)
      summary.mega.push({
        action,
        status: megaRes.status,
        count: megaBody.results.length,
        clusters: megaBody.clusters.length,
        enginesResponded: megaBody.meta?.engines_responded,
        enginesFailed: megaBody.meta?.engines_failed,
        top: summarizeTop(megaBody),
      })
    }

    const finalBrowserView = await waitForJson(`${base}/v1/search/browser-view/status`, 30000)
    assert.equal(typeof finalBrowserView.active, 'boolean', 'Browser View status missing active flag')
    assert.ok(finalBrowserView.mode, 'Browser View status missing mode')
    assert.ok(finalBrowserView.status, 'Browser View status missing lifecycle status')
    assert.ok(finalBrowserView.proxyMode, 'Browser View status missing proxy mode')

    const finalStats = await waitForJson(`${base}/v1/search/stats`, 30000)
    assert.ok(
      getRequestTotal(finalStats) > getRequestTotal(initialStats),
      `Search stats did not increase: before=${JSON.stringify(initialStats.requests)} after=${JSON.stringify(finalStats.requests)}`
    )
    for (const engine of engines) {
      assert.ok(
        Number(finalStats.requests?.per_engine?.[engine] || 0) > Number(initialStats.requests?.per_engine?.[engine] || 0),
        `Search stats did not record required engine ${engine}`
      )
    }
    for (const action of actions) {
      assert.ok(
        Number(finalStats.requests?.per_action?.[action] || 0) > Number(initialStats.requests?.per_action?.[action] || 0),
        `Search stats did not record required action ${action}`
      )
    }

    const finalLogs = await waitForJson(`${base}/v1/search/logs/recent?limit=20`, 30000)
    assert.ok(finalLogs.total > initialLogs.total, `Search request logs did not increase: before=${initialLogs.total} after=${finalLogs.total}`)
    for (const action of actions) {
      const query = queries[action]
      assert.ok(
        finalLogs.logs.some(log => log.userInput === query && log.url.includes(`/v1/search/`)),
        `Search logs did not include query "${query}" for action ${action}`
      )
    }

    summary.browserViewFinal = finalBrowserView
    summary.stats.after = finalStats.requests
    summary.logs.after = finalLogs.total
    summary.logs.recent = finalLogs.logs
    console.log(JSON.stringify(summary, null, 2))
  } finally {
    terminate(child)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

#!/usr/bin/env node

const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')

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

async function fetchJson(url, options) {
  const res = await fetch(url, options)
  const body = await res.json().catch(() => ({}))
  return { res, body }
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
  const timeoutMs = Number(process.env.SEARCH_AI_E2E_TIMEOUT_MS || 240000)
  const query = process.env.SEARCH_AI_E2E_QUERY || 'TypeScript decorators'
  const engines = process.env.SEARCH_AI_E2E_ENGINES || 'bing,duckduckgo'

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

    const models = await waitForJson(`${base}/v1/models`, 30000)
    assert.ok(Array.isArray(models.data), 'Models response is malformed')
    assert.ok(models.data.length > 0, 'AI Search E2E requires at least one active chat provider account and model')
    const model = process.env.SEARCH_AI_E2E_MODEL || models.data[0].id

    const beforeStats = await waitForJson(`${base}/v1/search/stats`, 30000)
    const beforeLogs = await waitForJson(`${base}/v1/search/logs/recent?limit=5`, 30000)

    const payload = {
      text: query,
      providerIds: process.env.SEARCH_AI_E2E_PROVIDER_IDS
        ? process.env.SEARCH_AI_E2E_PROVIDER_IDS.split(',').map(item => item.trim()).filter(Boolean)
        : undefined,
      model,
      providerId: process.env.SEARCH_AI_E2E_PROVIDER_ID || undefined,
      accountId: process.env.SEARCH_AI_E2E_ACCOUNT_ID || undefined,
    }

    const { res, body } = await fetchJson(`${base}/v1/search/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    assert.equal(res.status, 200, `AI Search failed: ${JSON.stringify(body)}`)
    assert.equal(body.mode, 'provider_web_search', 'AI Search did not use provider-native web search mode')
    assert.ok(Array.isArray(body.responses) && body.responses.length > 0, 'AI Search returned no provider responses')
    assert.ok(body.responses.some(item => item.ok && item.answer), `AI Search returned no successful provider answer: ${JSON.stringify(body.responses)}`)
    assert.ok(Array.isArray(body.provider_status) && body.provider_status.length === body.responses.length, 'AI Search provider_status is missing or malformed')

    const afterStats = await waitForJson(`${base}/v1/search/stats`, 30000)
    assert.ok(
      Number(afterStats.requests?.total || 0) > Number(beforeStats.requests?.total || 0),
      'Search stats did not increase after AI Search'
    )

    const afterLogs = await waitForJson(`${base}/v1/search/logs/recent?limit=20`, 30000)
    assert.ok(afterLogs.total > beforeLogs.total, 'Search logs did not increase after AI Search')
    assert.ok(afterLogs.logs.some(log => log.url === '/v1/search/ai' && log.userInput === query), 'Search logs missing /v1/search/ai entry')

    console.log(JSON.stringify({
      aiSearch: {
        base,
        query,
        model,
        mode: body.mode,
        providers: body.responses.map(item => ({
          ok: item.ok,
          provider: item.provider,
          model: item.model,
          error: item.error,
          answerPreview: item.answer?.slice(0, 160),
        })),
      },
    }, null, 2))
  } finally {
    terminate(child)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

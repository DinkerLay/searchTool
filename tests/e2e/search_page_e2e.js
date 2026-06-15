#!/usr/bin/env node

const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const electron = require('electron')

async function waitForHttp(url, timeoutMs) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
      lastError = new Error(`${url} returned HTTP ${res.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw lastError || new Error(`Timed out waiting for ${url}`)
}

function createRendererUrlTracker(timeoutMs) {
  let resolved = false
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  const timer = setTimeout(() => {
    if (!resolved) reject(new Error('Timed out waiting for renderer dev server URL'))
  }, timeoutMs)

  return {
    promise,
    push(text) {
      const match = text.match(/Local:\s+(http:\/\/localhost:\d+\/)/)
      if (!match || resolved) return
      resolved = true
      clearTimeout(timer)
      resolve(match[1])
    },
  }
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
  const proxyBase = `http://${host}:${port}`
  const timeoutMs = Number(process.env.SEARCH_PAGE_E2E_TIMEOUT_MS || 180000)
  const rendererTracker = createRendererUrlTracker(timeoutMs)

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

  child.stdout.on('data', chunk => {
    const text = chunk.toString()
    rendererTracker.push(text)
    process.stdout.write(`[dev] ${text}`)
  })
  child.stderr.on('data', chunk => process.stderr.write(`[dev] ${chunk}`))

  try {
    const rendererBase = process.env.SEARCH_PAGE_E2E_RENDERER_URL
      ? process.env.SEARCH_PAGE_E2E_RENDERER_URL.replace(/#.*$/, '').replace(/\/$/, '/')
      : await rendererTracker.promise
    const rendererUrl = process.env.SEARCH_PAGE_E2E_RENDERER_URL || `${rendererBase}#/search`

    await waitForHttp(rendererBase, timeoutMs)

    const driver = spawn(electron, ['tests/e2e/search_page_driver.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        SEARCH_PAGE_E2E_RENDERER_URL: rendererUrl,
        SEARCH_PAGE_E2E_QUERY: process.env.SEARCH_PAGE_E2E_QUERY || 'Electron BrowserWindow documentation',
        SEARCH_PAGE_E2E_ENGINE: process.env.SEARCH_PAGE_E2E_ENGINE || 'bing',
        SEARCH_PAGE_E2E_ACTION: process.env.SEARCH_PAGE_E2E_ACTION || 'search',
        SEARCH_PAGE_E2E_MODE: process.env.SEARCH_PAGE_E2E_MODE || 'search',
        SEARCH_PAGE_E2E_PROXY_BASE: proxyBase,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let summaryLine = ''
    driver.stdout.on('data', chunk => {
      const text = chunk.toString()
      process.stdout.write(`[page] ${text}`)
      const line = text.split(/\r?\n/).find(item => item.startsWith('PAGE_E2E_SUMMARY '))
      if (line) summaryLine = line
    })
    driver.stderr.on('data', chunk => process.stderr.write(`[page] ${chunk}`))

    const code = await new Promise(resolve => driver.on('exit', resolve))
    assert.equal(code, 0, `Page E2E driver exited with code ${code}`)
    assert.ok(summaryLine, 'Page E2E did not print result summary')

    const summary = JSON.parse(summaryLine.slice('PAGE_E2E_SUMMARY '.length))
    if (summary.mode === 'ai') {
      assert.equal(summary.hasAiAnswer, true, 'Page AI Search summary did not render an answer')
    } else if (summary.mode === 'fetch') {
      assert.ok(summary.top?.url, 'Page Fetch summary has no target URL')
    } else {
      assert.ok(summary.resultCount > 0, 'Page E2E summary has no results')
    }
    console.log(JSON.stringify({ pageE2E: summary }, null, 2))
  } finally {
    terminate(child)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

#!/usr/bin/env node

const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const electron = require('electron')

function csvEnv(name, fallback = '') {
  return String(process.env[name] || fallback)
    .split(',')
    .map((value) => value.trim())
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
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value))
}

function assertArrayContainsAll(actual, expected, label) {
  for (const item of expected) {
    assert.ok(actual.includes(item), `${label} missing required value "${item}": ${JSON.stringify(actual)}`)
  }
}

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
    await new Promise((resolve) => setTimeout(resolve, 1000))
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
      const match = text.match(/RENDERER_URL\s+(http:\/\/[^\s]+\/)|Local:\s+(http:\/\/[^\s]+\/)/)
      if (!match || resolved) return
      resolved = true
      clearTimeout(timer)
      resolve((match[1] || match[2]).replace('localhost', '127.0.0.1'))
    },
  }
}

function createSummaryTracker(prefix) {
  let buffer = ''
  let summaryLine = ''

  return {
    push(text) {
      buffer += text
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (line.startsWith(prefix)) {
          summaryLine = line
        }
      }
    },
    getSummaryLine() {
      return summaryLine
    },
  }
}

function terminate(child) {
  if (!child || child.killed) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' })
    } else if (child.pid) {
      process.kill(-child.pid, 'SIGTERM')
    } else {
      child.kill('SIGTERM')
    }
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {}
  }
}

function npxCommand() {
  return process.platform === 'win32' ? 'npx.cmd' : 'npx'
}

function waitForExit(child, label, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      terminate(child)
      reject(new Error(`${label} timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      resolve({ code, signal })
    })
  })
}

async function findAvailablePort(host, startPort, attempts = 20) {
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = startPort + offset
    const available = await new Promise((resolve) => {
      const server = net.createServer()
      server.unref()
      server.on('error', () => resolve(false))
      server.listen(port, host, () => {
        server.close(() => resolve(true))
      })
    })
    if (available) {
      return port
    }
  }

  throw new Error(`Unable to find an available port near ${startPort} on ${host}`)
}

async function resolveProxyRuntime() {
  const rawBase = process.env.SEARCH_PAGE_E2E_PROXY_BASE
  if (rawBase) {
    const parsed = new URL(rawBase)
    const host = parsed.hostname || '127.0.0.1'
    const port = Number(parsed.port || 80) || 80
    return {
      host,
      port,
      base: `http://${host}:${port}`,
      source: 'env-base',
    }
  }

  const host = process.env.SEARCH_PAGE_E2E_PROXY_HOST
    || process.env.SEARCH_DEV_E2E_HOST
    || '127.0.0.1'
  const explicitPort = process.env.SEARCH_PAGE_E2E_PROXY_PORT || process.env.SEARCH_DEV_E2E_PORT
  const port = explicitPort
    ? Number(explicitPort)
    : await findAvailablePort(host, numberEnv('SEARCH_PAGE_E2E_PROXY_START_PORT', 18081))

  return {
    host,
    port,
    base: `http://${host}:${port}`,
    source: explicitPort ? 'env-port' : 'auto-port',
  }
}

async function buildCurrentBranch(timeoutMs) {
  const child = spawn(npxCommand(), ['electron-vite', 'build'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      FORCE_COLOR: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  child.stdout.on('data', (chunk) => process.stdout.write(`[build] ${chunk}`))
  child.stderr.on('data', (chunk) => process.stderr.write(`[build] ${chunk}`))

  const { code, signal } = await waitForExit(child, 'electron-vite build', timeoutMs)
  assert.equal(signal, null, `electron-vite build exited from signal ${signal}`)
  assert.equal(code, 0, `electron-vite build exited with code ${code}`)
}

function assertFetchSummary(summary) {
  const expectCaptcha = booleanEnv('SEARCH_PAGE_E2E_EXPECT_CAPTCHA', false)
  const expectedFetchMethod = process.env.SEARCH_PAGE_E2E_EXPECT_FETCH_METHOD || ''
  const expectedActions = csvEnv('SEARCH_PAGE_E2E_EXPECT_ACTIONS', '')
  const expectedQualitySignals = csvEnv('SEARCH_PAGE_E2E_EXPECT_QUALITY_SIGNALS', '')
  const expectedFinalUrlIncludes = process.env.SEARCH_PAGE_E2E_EXPECT_FINAL_URL_INCLUDES || ''
  const expectedTitleIncludes = process.env.SEARCH_PAGE_E2E_EXPECT_TITLE_INCLUDES || ''
  const requirePublisher = booleanEnv('SEARCH_PAGE_E2E_EXPECT_PUBLISHER', false)
  const requireOriginalSource = booleanEnv('SEARCH_PAGE_E2E_EXPECT_ORIGINAL_SOURCE', false)
  const expectedProxyMode = process.env.SEARCH_PAGE_E2E_EXPECT_PROXY_MODE || 'system'
  const expectedVerifyProxyMode = process.env.SEARCH_PAGE_E2E_EXPECT_VERIFY_PROXY_MODE || 'system'
  const expectedVerifyPartition = process.env.SEARCH_PAGE_E2E_EXPECT_VERIFY_PARTITION || ''
  const expectedVerifyUrlIncludes = process.env.SEARCH_PAGE_E2E_EXPECT_VERIFY_URL_INCLUDES || ''
  const expectedBrowserViewStatus = process.env.SEARCH_PAGE_E2E_EXPECT_BROWSER_VIEW_STATUS || (expectCaptcha ? 'captcha' : 'done')
  const expectAutoVerify = booleanEnv('SEARCH_PAGE_E2E_EXPECT_AUTO_VERIFY', expectCaptcha)
  const minPreviewLength = numberEnv('SEARCH_PAGE_E2E_MIN_PREVIEW_LENGTH', 200)
  const minExcerptLength = numberEnv('SEARCH_PAGE_E2E_MIN_EXCERPT_LENGTH', 0)
  const minLinks = numberEnv('SEARCH_PAGE_E2E_MIN_LINKS', 0)
  const minQualityScore = numberEnv('SEARCH_PAGE_E2E_MIN_QUALITY_SCORE', 0)
  const allowedCaptchaStatuses = parseAllowedStatuses('SEARCH_PAGE_E2E_EXPECT_CAPTCHA_STATUSES', [200, 409])

  assert.match(summary.browserView?.text || '', /Fetch Browser View/i)
  assert.equal(summary.browserView?.snapshot?.engine, 'fetch', 'Fetch Browser View did not report engine=fetch')
  assert.equal(summary.browserView?.snapshot?.action, 'read', 'Fetch Browser View did not report action=read')

  if (expectedBrowserViewStatus) {
    assert.equal(
      summary.browserView?.snapshot?.status,
      expectedBrowserViewStatus,
      `Fetch Browser View status mismatch: expected ${expectedBrowserViewStatus}`,
    )
  }

  if (summary.captcha) {
    assert.equal(expectCaptcha, true, 'Did not expect a fetch captcha state')
    assert.ok(allowedCaptchaStatuses.includes(summary.responseStatus), `Unexpected fetch captcha status ${summary.responseStatus}`)
    assert.equal(summary.captcha.reason, 'captcha_required')
    assert.ok(summary.captcha.message, 'Fetch captcha response missing message')
    assert.ok(summary.captcha.verifyUrl, 'Fetch captcha response missing verifyUrl')
    assert.ok(summary.captcha.verifyPartition, 'Fetch captcha response missing verifyPartition')
    assert.equal(summary.captcha.verifyProxyMode, expectedVerifyProxyMode, 'Fetch captcha proxy mode mismatch')
    assert.ok(summary.visible?.hasCaptchaBanner, 'Fetch captcha banner not visible')
    assert.ok(summary.visible?.hasOpenVerificationWindow, 'Fetch captcha state did not expose Open Verification Window')
    assert.equal(summary.browserView?.snapshot?.proxyMode || 'system', expectedProxyMode, 'Fetch Browser View proxy mode mismatch')

    if (expectedVerifyPartition) {
      assert.ok(
        String(summary.captcha.verifyPartition).includes(expectedVerifyPartition),
        `Fetch captcha verify partition mismatch: ${summary.captcha.verifyPartition}`,
      )
    }

    if (expectedVerifyUrlIncludes) {
      assert.ok(
        String(summary.captcha.verifyUrl).includes(expectedVerifyUrlIncludes),
        `Fetch captcha verify URL mismatch: ${summary.captcha.verifyUrl}`,
      )
    }

    if (expectAutoVerify) {
      assert.equal(summary.captcha.verificationPatched, true, 'Fetch captcha verification bridge was not patched for observation')
      const realVerificationWindowObserved = summary.captcha.realVerificationWindow?.observed === true
      assert.ok(
        summary.captcha.verificationCallCount > 0 || realVerificationWindowObserved,
        'Fetch captcha did not trigger in-app verification open',
      )
      assert.equal(
        summary.captcha.realVerificationWindow?.observed,
        true,
        'Fetch captcha did not open a real Electron verification window',
      )
      assert.equal(
        summary.captcha.realVerificationWindow?.parentMatchesMainWindow,
        true,
        'Verification window was not parented to the app main window',
      )

      if (summary.captcha.verificationCallCount > 0) {
        const verificationPayload = summary.captcha.verificationCalls?.[0]?.payload
        assert.ok(verificationPayload, 'Fetch captcha verification payload missing')
        assert.equal(verificationPayload.url, summary.captcha.verifyUrl, 'Fetch captcha verification URL mismatch')
        assert.equal(
          verificationPayload.proxyMode,
          summary.captcha.verifyProxyMode,
          'Fetch captcha verification proxy mode mismatch',
        )
        if (summary.captcha.verifyPartition) {
          assert.equal(
            verificationPayload.partition,
            summary.captcha.verifyPartition,
            'Fetch captcha verification partition mismatch',
          )
        }
      } else {
        assert.equal(
          summary.captcha.realVerificationWindow?.requestedUrl || summary.captcha.realVerificationWindow?.url,
          summary.captcha.verifyUrl,
          'Fetch captcha verification window URL mismatch',
        )
        assert.equal(
          summary.captcha.realVerificationWindow?.proxyMode,
          summary.captcha.verifyProxyMode,
          'Fetch captcha verification window proxy mode mismatch',
        )
        if (summary.captcha.verifyPartition) {
          assert.equal(
            summary.captcha.realVerificationWindow?.partition,
            summary.captcha.verifyPartition,
            'Fetch captcha verification window partition mismatch',
          )
        }
      }
    }

    return
  }

  assert.equal(expectCaptcha, false, 'Expected a fetch captcha state but received a result')
  assert.equal(summary.responseStatus, 200, `Fetch result returned unexpected HTTP status ${summary.responseStatus}`)
  assert.ok(summary.title, 'Fetch result missing title')
  assert.ok(summary.finalUrl, 'Fetch result missing finalUrl')
  assert.ok(summary.visible?.hasMethod, 'Fetch method row is not visible')
  assert.ok(summary.visible?.hasContentType, 'Fetch content-type row is not visible')
  assert.ok(summary.visible?.hasPreview, 'Fetch preview is not visible')
  assert.ok(summary.previewLength >= minPreviewLength, `Fetch preview too short: ${summary.previewLength} < ${minPreviewLength}`)
  assert.equal(summary.browserView?.snapshot?.proxyMode || 'system', expectedProxyMode, 'Fetch Browser View proxy mode mismatch')

  if (expectedFetchMethod) {
    assert.equal(summary.fetchMethod, expectedFetchMethod, 'Fetch method mismatch')
  } else {
    assert.ok(summary.fetchMethod, 'Fetch result missing fetchMethod')
  }

  if (expectedFinalUrlIncludes) {
    assert.ok(
      String(summary.finalUrl).includes(expectedFinalUrlIncludes),
      `Fetch finalUrl mismatch: ${summary.finalUrl}`,
    )
  }

  if (expectedTitleIncludes) {
    assert.ok(
      String(summary.title).toLowerCase().includes(expectedTitleIncludes.toLowerCase()),
      `Fetch title mismatch: ${summary.title}`,
    )
  }

  if (minExcerptLength > 0) {
    assert.ok(summary.excerptLength >= minExcerptLength, `Fetch excerpt too short: ${summary.excerptLength}`)
  }

  if (minLinks > 0) {
    assert.ok(summary.linksCount >= minLinks, `Fetch links count too low: ${summary.linksCount}`)
  }

  if (requirePublisher) {
    assert.ok(summary.publisher, 'Fetch result missing publisher')
  }

  if (requireOriginalSource) {
    assert.ok(summary.originalSourceUrl, 'Fetch result missing original source URL')
  }

  if (summary.originalSourceUrl) {
    assert.ok(summary.visible?.hasOriginalSource, 'Fetch original source summary is not visible')
  }

  if (summary.actionsTaken?.length > 0) {
    assert.ok(summary.visible?.hasActionsTaken, 'Fetch actions taken block is not visible')
  }

  if (summary.qualityScore !== null) {
    assert.ok(summary.visible?.hasQuality, 'Fetch quality block is not visible')
  }

  if (expectedActions.length > 0) {
    assertArrayContainsAll(summary.actionsTaken || [], expectedActions, 'Fetch actionsTaken')
  }

  if (minQualityScore > 0 || expectedQualitySignals.length > 0) {
    assert.ok(typeof summary.qualityScore === 'number', 'Fetch result missing quality score')
    assert.ok(summary.qualityScore >= minQualityScore, `Fetch quality score too low: ${summary.qualityScore}`)
    assertArrayContainsAll(summary.qualitySignals || [], expectedQualitySignals, 'Fetch qualitySignals')
  }
}

function assertSearchCaptchaSummary(summary) {
  const expectedVerifyProxyMode = process.env.SEARCH_PAGE_E2E_EXPECT_VERIFY_PROXY_MODE || 'system'
  const expectedBrowserViewStatus = process.env.SEARCH_PAGE_E2E_EXPECT_BROWSER_VIEW_STATUS || 'captcha'

  assert.ok(summary.captcha, 'Expected a structured search captcha summary')
  assert.equal(summary.captcha.reason, 'captcha_required', 'Search captcha reason mismatch')
  assert.ok(summary.captcha.message, 'Search captcha message missing')
  assert.ok(summary.captcha.verifyUrl, 'Search captcha verifyUrl missing')
  assert.ok(summary.visible?.hasCaptchaBanner, 'Search captcha banner not visible')
  assert.ok(summary.visible?.hasOpenVerificationWindow, 'Search captcha action is not visible')
  assert.equal(summary.browserView?.snapshot?.status, expectedBrowserViewStatus, 'Search Browser View status mismatch')
  assert.equal(summary.captcha.verifyProxyMode, expectedVerifyProxyMode, 'Search captcha proxy mode mismatch')
}

async function main() {
  const timeoutMs = numberEnv('SEARCH_PAGE_E2E_TIMEOUT_MS', 240000)
  const buildTimeoutMs = numberEnv('SEARCH_PAGE_E2E_BUILD_TIMEOUT_MS', 300000)
  const rendererTracker = createRendererUrlTracker(timeoutMs)
  let userDataDir = ''
  const rendererChild = spawn('node', ['tests/e2e/search_page_renderer_server.js'], {
    cwd: process.cwd(),
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  rendererChild.stdout.on('data', (chunk) => {
    const text = chunk.toString()
    rendererTracker.push(text)
    process.stdout.write(`[renderer] ${text}`)
  })
  rendererChild.stderr.on('data', (chunk) => process.stderr.write(`[renderer] ${chunk}`))

  try {
    const rendererBase = process.env.SEARCH_PAGE_E2E_RENDERER_URL
      ? process.env.SEARCH_PAGE_E2E_RENDERER_URL.replace(/#.*$/, '').replace(/\/$/, '/')
      : await rendererTracker.promise
    const rendererUrl = process.env.SEARCH_PAGE_E2E_RENDERER_URL || `${rendererBase}#/search`
    const proxyRuntime = await resolveProxyRuntime()
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat2api-page-e2e-'))

    await waitForHttp(rendererBase, timeoutMs)
    await buildCurrentBranch(buildTimeoutMs)

    const summaryTracker = createSummaryTracker('PAGE_E2E_SUMMARY ')
    const appChild = spawn(electron, ['.', `--user-data-dir=${userDataDir}`], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        ELECTRON_RENDERER_URL: rendererUrl,
        SEARCH_PAGE_E2E_RENDERER_URL: rendererUrl,
        SEARCH_PAGE_E2E_APP_DRIVER: '1',
        SEARCH_PAGE_E2E_PROXY_BASE: proxyRuntime.base,
        SEARCH_PAGE_E2E_PROXY_HOST: proxyRuntime.host,
        SEARCH_PAGE_E2E_PROXY_PORT: String(proxyRuntime.port),
        SEARCH_E2E_AUTOSTART_PROXY: '1',
        SEARCH_E2E_PROXY_HOST: proxyRuntime.host,
        SEARCH_E2E_PROXY_PORT: String(proxyRuntime.port),
        SEARCH_PAGE_E2E_DELEGATE_VERIFY_WINDOW: process.env.SEARCH_PAGE_E2E_DELEGATE_VERIFY_WINDOW || '1',
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    appChild.stdout.on('data', (chunk) => {
      const text = chunk.toString()
      process.stdout.write(`[app] ${text}`)
      summaryTracker.push(text)
    })
    appChild.stderr.on('data', (chunk) => process.stderr.write(`[app] ${chunk}`))

    const { code, signal } = await waitForExit(appChild, 'search_page_e2e Electron app', timeoutMs)
    assert.equal(signal, null, `Page E2E app exited from signal ${signal}`)
    assert.equal(code, 0, `Page E2E app exited with code ${code}`)

    const summaryLine = summaryTracker.getSummaryLine()
    assert.ok(summaryLine, 'Page E2E did not print result summary')

    const summary = JSON.parse(summaryLine.slice('PAGE_E2E_SUMMARY '.length))
    assert.equal(summary.driverSurface, 'electron-main-window', 'Page E2E did not drive the real Electron main window')
    assert.ok(String(summary.mainWindowUrl || '').includes('#/search'), `App main window did not load the Search page: ${summary.mainWindowUrl}`)

    if (summary.probe) {
      console.log(JSON.stringify({
        pageE2E: summary,
        proxyRuntime,
      }, null, 2))
      return
    }

    if (summary.mode === 'ai') {
      assert.equal(summary.hasAiAnswer, true, 'Page AI Search summary did not render an answer')
    } else if (summary.mode === 'fetch') {
      assertFetchSummary(summary)
    } else {
      if (booleanEnv('SEARCH_PAGE_E2E_EXPECT_CAPTCHA', false)) {
        assertSearchCaptchaSummary(summary)
      } else {
        assert.ok(summary.resultCount > 0, 'Page E2E summary has no results')
      }
    }

    console.log(JSON.stringify({
      pageE2E: summary,
      proxyRuntime,
    }, null, 2))
  } finally {
    terminate(rendererChild)
    if (userDataDir) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true })
      } catch {}
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const orchestratorPath = join(root, 'src/extensions/discovery/main/fetch/orchestrator.ts')

async function loadOrchestrator() {
  assert.equal(existsSync(orchestratorPath), true, 'expected orchestrator module to exist')
  return import('../../../src/extensions/discovery/main/fetch/orchestrator.ts')
}

function buildRequest(overrides: Partial<{
  render: 'auto' | 'http' | 'browser'
}> = {}) {
  return {
    url: 'https://example.com/article',
    mode: 'readable' as const,
    format: 'markdown' as const,
    render: overrides.render || 'auto',
    proxyMode: 'system' as const,
    timeoutMs: 30000,
    maxChars: 12000,
    includeLinks: true,
    includeImages: false,
  }
}

test('runFetchPipeline returns the finalized http result when fallback is unnecessary', async () => {
  const { runFetchPipeline } = await loadOrchestrator()

  const response = await runFetchPipeline(buildRequest(), {
    acquireHttp: async (request: any) => ({
      rawHtml: '<html><body><article>Enough readable content</article></body></html>',
      contentType: 'text/html; charset=utf-8',
      extracted: {
        ok: true,
        url: request.url,
        final_url: request.url,
        fetch_method: 'http',
        text: 'A'.repeat(900),
        markdown: 'A'.repeat(900),
        actions_taken: ['acquire:http'],
      },
    }),
  })

  assert.equal(response.fetch_method, 'http')
  assert.deepEqual(response.actions_taken, ['acquire:http'])
})

test('runFetchPipeline appends a normalized browser fallback action when the browser path wins', async () => {
  const { runFetchPipeline } = await loadOrchestrator()
  let browserCalls = 0

  const response = await runFetchPipeline(buildRequest(), {
    acquireHttp: async (request: any) => ({
      rawHtml: '<html><body><div id="__next"></div><main>Hydrated content shell</main></body></html>',
      contentType: 'text/html; charset=utf-8',
      extracted: {
        ok: true,
        url: request.url,
        final_url: request.url,
        fetch_method: 'http',
        text: 'B'.repeat(420),
        markdown: 'B'.repeat(420),
        actions_taken: ['acquire:http'],
      },
    }),
    acquireBrowser: async (request: any) => {
      browserCalls += 1
      return {
        ok: true,
        url: request.url,
        final_url: `${request.url}?view=browser`,
        fetch_method: 'browser',
        text: 'Rendered browser text',
        markdown: 'Rendered browser text',
        actions_taken: ['acquire:browser', 'extract:shadow-dom', 'extract:shadow-dom'],
      }
    },
  })

  assert.equal(browserCalls, 1)
  assert.equal(response.fetch_method, 'browser')
  assert.equal(response.final_url, 'https://example.com/article?view=browser')
  assert.deepEqual(response.actions_taken, ['acquire:http', 'fallback:browser', 'acquire:browser', 'extract:shadow-dom'])
})

test('runFetchPipeline escalates auto mode to the browser when http quality is weak', async () => {
  const { runFetchPipeline } = await loadOrchestrator()
  let browserCalls = 0

  const response = await runFetchPipeline(buildRequest(), {
    acquireHttp: async (request: any) => ({
      rawHtml: '<html><body><article><button>Continue reading</button><p>More for You</p></article></body></html>',
      contentType: 'text/html; charset=utf-8',
      extracted: {
        ok: true,
        url: request.url,
        final_url: request.url,
        fetch_method: 'http',
        title: 'MSN',
        text: 'Continue reading More for You',
        markdown: 'Continue reading',
        actions_taken: ['acquire:http'],
      },
    }),
    acquireBrowser: async (request: any) => {
      browserCalls += 1
      return {
        ok: true,
        url: request.url,
        final_url: `${request.url}?rendered=1`,
        fetch_method: 'browser',
        title: 'Recovered article',
        text: 'Rendered article body '.repeat(80),
        markdown: '# Recovered article\n\n' + 'Rendered article body '.repeat(40),
        actions_taken: ['acquire:browser', 'extract:shadow-dom'],
      }
    },
  })

  assert.equal(browserCalls, 1)
  assert.equal(response.fetch_method, 'browser')
  assert.equal(response.final_url, 'https://example.com/article?rendered=1')
  assert.deepEqual(response.actions_taken, ['acquire:http', 'fallback:browser', 'acquire:browser', 'extract:shadow-dom'])
  assert.ok((response.quality?.score || 0) >= 0.6)
})

test('runFetchPipeline still honors an explicit browser render request after the http probe', async () => {
  const { runFetchPipeline } = await loadOrchestrator()
  let httpCalls = 0
  let browserCalls = 0

  const response = await runFetchPipeline(buildRequest({ render: 'browser' }), {
    acquireHttp: async (request: any) => {
      httpCalls += 1
      return {
        rawHtml: '<html><body><article>Plenty of readable content</article></body></html>',
        contentType: 'text/html; charset=utf-8',
        extracted: {
          ok: true,
          url: request.url,
          final_url: request.url,
          fetch_method: 'http',
          text: 'C'.repeat(2400),
          markdown: 'C'.repeat(2400),
          actions_taken: ['acquire:http'],
        },
      }
    },
    acquireBrowser: async (request: any) => {
      browserCalls += 1
      return {
        ok: true,
        url: request.url,
        final_url: `${request.url}#browser`,
        fetch_method: 'browser',
        text: 'Explicit browser render content',
        markdown: 'Explicit browser render content',
        actions_taken: ['acquire:browser', 'extract:shadow-dom'],
      }
    },
  })

  assert.equal(httpCalls, 1)
  assert.equal(browserCalls, 1)
  assert.equal(response.fetch_method, 'browser')
  assert.deepEqual(response.actions_taken, ['acquire:http', 'acquire:browser', 'extract:shadow-dom'])
})

test('runFetchPipeline returns captcha envelopes directly from the http stage', async () => {
  const { runFetchPipeline } = await loadOrchestrator()
  let browserCalls = 0

  const response = await runFetchPipeline(buildRequest(), {
    acquireHttp: async () => ({
      reason: 'captcha_required',
      message: 'Human verification required before the page content can be fetched.',
      verify_url: 'https://example.com/article',
      verify_partition: 'persist:discovery-fetch-http',
      verify_proxy_mode: 'system',
      engine: 'fetch',
      action: 'read',
    }),
    acquireBrowser: async () => {
      browserCalls += 1
      throw new Error('browser acquisition should not run after captcha')
    },
  })

  assert.equal(browserCalls, 0)
  assert.equal(response.reason, 'captcha_required')
  assert.equal(response.verify_partition, 'persist:discovery-fetch-http')
})

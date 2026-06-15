import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeDiscoveryFetchRequest, shouldFallbackToBrowser } from '../../../src/extensions/discovery/main/fetch/request.ts'

test('normalizes discovery fetch requests with defaults', () => {
  const normalized = normalizeDiscoveryFetchRequest({
    url: 'https://example.com/docs?id=1',
  })

  assert.equal(normalized.url, 'https://example.com/docs?id=1')
  assert.equal(normalized.mode, 'readable')
  assert.equal(normalized.format, 'markdown')
  assert.equal(normalized.render, 'auto')
  assert.equal(normalized.proxyMode, 'system')
  assert.equal(normalized.timeoutMs, 30000)
  assert.equal(normalized.maxChars, 12000)
  assert.equal(normalized.includeLinks, true)
  assert.equal(normalized.includeImages, false)
})

test('rejects invalid discovery fetch URLs', () => {
  assert.throws(() => normalizeDiscoveryFetchRequest({ url: 'file:///etc/passwd' }), /valid http or https URL/)
  assert.throws(() => normalizeDiscoveryFetchRequest({ url: '' }), /Fetch URL is required/)
})

test('falls back to browser rendering for short or app-shell html in auto mode', () => {
  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html; charset=utf-8',
    textLength: 120,
    html: '<html><body><div id="__next"></div></body></html>',
  }), true)

  assert.equal(shouldFallbackToBrowser({
    render: 'http',
    contentType: 'text/html; charset=utf-8',
    textLength: 12,
    html: '<html></html>',
  }), false)

  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'application/pdf',
    textLength: 12,
    html: '',
  }), false)
})

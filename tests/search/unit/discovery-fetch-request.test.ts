import test from 'node:test'
import assert from 'node:assert/strict'

import {
  isBrowserPageReadyForExtraction,
  normalizeDiscoveryFetchRequest,
  shouldFallbackToBrowser,
} from '../../../src/extensions/discovery/main/fetch/request.ts'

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

test('falls back to browser rendering below the short-text threshold in auto mode', () => {
  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html; charset=utf-8',
    textLength: 279,
    html: '<html><body><article>Short text</article></body></html>',
  }), true)
})

test('falls back to browser rendering for app-shell html in the mid-text band', () => {
  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html; charset=utf-8',
    textLength: 480,
    html: '<html><body><div id="__next"></div><article>meaningful content</article></body></html>',
  }), true)
})

test('keeps the http result once readable text reaches the substantial-content threshold', () => {
  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html; charset=utf-8',
    textLength: 800,
    html: '<html><body><div id="__next"></div><article>meaningful content</article></body></html>',
  }), false)
})

test('does not fall back for explicit http mode or non-html content', () => {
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

  assert.equal(shouldFallbackToBrowser({
    render: 'auto',
    contentType: 'text/html; charset=utf-8',
    textLength: 280,
    html: '<html><body><article>Plain server-rendered content</article></body></html>',
  }), false)
})

test('browser extraction starts once the DOM is readable instead of waiting for full load', () => {
  assert.equal(isBrowserPageReadyForExtraction({
    readyState: 'interactive',
    textLength: 200,
  }), true)

  assert.equal(isBrowserPageReadyForExtraction({
    readyState: 'complete',
    textLength: 140,
  }), true)

  assert.equal(isBrowserPageReadyForExtraction({
    readyState: 'loading',
    textLength: 1000,
  }), false)

  assert.equal(isBrowserPageReadyForExtraction({
    readyState: 'interactive',
    textLength: 40,
  }), false)
})

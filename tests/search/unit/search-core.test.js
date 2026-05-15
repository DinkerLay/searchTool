const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')

function normalizeUrlForClustering(input) {
  const trackingParams = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'])
  const url = new URL(input)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (trackingParams.has(key.toLowerCase())) url.searchParams.delete(key)
  }
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '')
  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString()
}

function buildClusterId(url) {
  return `c_${crypto.createHash('md5').update(url).digest('hex').slice(0, 16)}`
}

test('normalizes search URLs for dedupe', () => {
  assert.equal(
    normalizeUrlForClustering('https://www.example.com/path/?utm_source=x&a=1#section'),
    'https://example.com/path?a=1'
  )
})

test('cluster ids are deterministic', () => {
  const normalized = normalizeUrlForClustering('https://example.com/docs')
  assert.equal(buildClusterId(normalized), buildClusterId(normalized))
})


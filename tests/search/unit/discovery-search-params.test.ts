import test from 'node:test'
import assert from 'node:assert/strict'

import { appendDiscoverySearchParams } from '../../../src/extensions/discovery/shared/searchParams.ts'

test('appends advanced discovery search parameters to URLSearchParams', () => {
  const params = new URLSearchParams()

  appendDiscoverySearchParams(params, {
    text: 'nvidia',
    limit: 5,
    dedupe: true,
    merge: true,
    lang: 'en-US',
    region: 'us',
    date: 'd1',
    site: 'nvidia.com',
    file: 'pdf',
    timeoutMs: 12000,
  })

  assert.equal(params.get('text'), 'nvidia')
  assert.equal(params.get('limit'), '5')
  assert.equal(params.get('lang'), 'en-US')
  assert.equal(params.get('region'), 'us')
  assert.equal(params.get('date'), 'd1')
  assert.equal(params.get('site'), 'nvidia.com')
  assert.equal(params.get('file'), 'pdf')
  assert.equal(params.get('timeoutMs'), '12000')
})

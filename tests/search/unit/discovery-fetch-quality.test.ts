import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeActionsTaken,
  normalizeFetchQuality,
} from '../../../src/extensions/discovery/main/fetch/contracts.ts'

test('normalizes quality score and signals', () => {
  const result = normalizeFetchQuality({
    score: 1.4,
    signals: ['sufficient-length', 'heading-found'],
  })

  assert.equal(result.score, 1)
  assert.deepEqual(result.signals, ['sufficient-length', 'heading-found'])
})

test('deduplicates action labels while preserving order', () => {
  assert.deepEqual(
    normalizeActionsTaken([
      'acquire:http',
      'fallback:browser',
      'fallback:browser',
      'extract:shadow-dom',
    ]),
    ['acquire:http', 'fallback:browser', 'extract:shadow-dom'],
  )
})

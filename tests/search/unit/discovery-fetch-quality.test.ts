import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeActionsTaken,
  normalizeFetchQuality,
} from '../../../src/extensions/discovery/main/fetch/contracts.ts'
import { scoreExtractionQuality } from '../../../src/extensions/discovery/main/fetch/quality.ts'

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

test('scores shell-only content below retry threshold', () => {
  const quality = scoreExtractionQuality({
    title: 'MSN',
    text: 'Continue reading More for You',
    markdown: 'Continue reading',
    links: [],
  })

  assert.ok(quality.score < 0.4)
  assert.match(quality.signals.join(' '), /shell-like/)
})

test('rewards substantial article content and original-source metadata', () => {
  const quality = scoreExtractionQuality({
    title: 'Supreme Court declines to revive Carter Page lawsuit',
    text: 'A'.repeat(1200),
    markdown: '# Supreme Court declines to revive Carter Page lawsuit\n\n' + 'B'.repeat(800),
    links: [
      { text: 'Related', url: 'https://example.com/related' },
    ],
    publisher: 'FOX News',
    original_source_url: 'https://www.foxnews.com/politics/carter-page-lawsuit',
  })

  assert.ok(quality.score >= 0.6)
  assert.match(quality.signals.join(' '), /sufficient-length/)
  assert.match(quality.signals.join(' '), /heading-found/)
  assert.match(quality.signals.join(' '), /original-source-found/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('search gateway does not record captcha responses as circuit-breaker failures', () => {
  const source = readFileSync(join(root, 'src/main/search/SearchGateway.ts'), 'utf8')

  assert.match(source, /if \(this\.shouldRecordFailure\(detail\?\.error\)\) \{\s*this\.circuitBreaker\.recordFailure\(engineId\)\s*\}/s)
  assert.match(source, /if \(this\.shouldRecordFailure\(error\.error\)\) \{\s*this\.circuitBreaker\.recordFailure\(error\.engine\)\s*\}/s)
  assert.match(source, /private shouldRecordFailure\(reason\?: string\): boolean \{\s*return String\(reason \|\| ''\)\.toLowerCase\(\) !== 'captcha'\s*\}/s)
})

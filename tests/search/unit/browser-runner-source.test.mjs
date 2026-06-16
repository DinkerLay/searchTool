import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('browser runner does not block on a full loadURL completion before polling page state', () => {
  const source = readFileSync(join(root, 'src/main/search/browser/BrowserRunner.ts'), 'utf8')

  assert.doesNotMatch(source, /await\s+Promise\.race\(\s*\[\s*win\.loadURL/)
  assert.match(source, /void\s+win\.loadURL\(args\.url\)\.catch/)
  assert.match(source, /waitForPageState\(win/)
})

test('browser runner converts page-state timeouts into a structured timeout error', () => {
  const source = readFileSync(join(root, 'src/main/search/browser/BrowserRunner.ts'), 'utf8')

  assert.match(source, /if\s*\(waitResult\s*===\s*'timeout'\)/)
  assert.match(source, /code:\s*'timeout'/)
  assert.match(source, /status:\s*'timeout'/)
})

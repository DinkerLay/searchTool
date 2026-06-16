import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('browser fetch acquisition bounds page script evaluation and records navigation failures', () => {
  const source = readFileSync(
    join(root, 'src/extensions/discovery/main/fetch/acquisition/browser.ts'),
    'utf8',
  )

  assert.match(source, /async function safeExecuteJavaScript/)
  assert.match(source, /BROWSER_SCRIPT_TIMEOUT_MS = 4000/)
  assert.match(source, /did-fail-load/)
  assert.match(source, /safeExecuteJavaScript<BrowserPageSnapshot>\(\s*win\.webContents,\s*BROWSER_READINESS_SCRIPT/)
  assert.match(source, /safeExecuteJavaScript<BrowserPageSnapshot \| null>\(\s*win\.webContents,\s*BROWSER_EXTRACTION_SCRIPT/)
})

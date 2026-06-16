import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('fetch service delegates the pipeline instead of owning browser or session acquisition', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/fetch/service.ts'), 'utf8')

  assert.match(source, /runFetchPipeline/)
  assert.doesNotMatch(source, /BrowserWindow/)
  assert.doesNotMatch(source, /\bsession\b/)
  assert.doesNotMatch(source, /createBrowserExtractionSnapshot/)
  assert.doesNotMatch(source, /extractFetchContentFromHtml/)
  assert.doesNotMatch(source, /shouldFallbackToBrowser/)
  assert.doesNotMatch(source, /isBrowserPageReadyForExtraction/)
  assert.doesNotMatch(source, /document\.body\?\.innerText/)
  assert.doesNotMatch(source, /document\.documentElement\.outerHTML/)
})

test('browser acquisition owns readable-DOM extraction and publishes fetch browser-view state', () => {
  const browserPath = join(root, 'src/extensions/discovery/main/fetch/acquisition/browser.ts')
  assert.equal(existsSync(browserPath), true, 'expected browser acquisition module to exist')

  const source = readFileSync(browserPath, 'utf8')
  assert.match(source, /createBrowserExtractionSnapshot/)
  assert.match(source, /isBrowserPageReadyForExtraction/)
  assert.match(source, /browserViewManager\.update/)
  assert.match(source, /engine:\s*'fetch'/)
  assert.match(source, /action:\s*'read'/)
  assert.match(source, /Browser fetch page did not become readable within/)
  assert.doesNotMatch(source, /document\.body\?\.innerText/)
  assert.doesNotMatch(source, /document\.documentElement\.outerHTML/)
})

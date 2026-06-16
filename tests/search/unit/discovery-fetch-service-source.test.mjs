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

test('http acquisition also publishes fetch browser-view state for loading, success, and captcha flows', () => {
  const httpPath = join(root, 'src/extensions/discovery/main/fetch/acquisition/http.ts')
  assert.equal(existsSync(httpPath), true, 'expected http acquisition module to exist')

  const source = readFileSync(httpPath, 'utf8')
  assert.match(source, /browserViewManager\.update\('fetch'/)
  assert.match(source, /engine:\s*'fetch'/)
  assert.match(source, /action:\s*'read'/)
  assert.match(source, /status:\s*'loading'/)
  assert.match(source, /status:\s*'done'/)
  assert.match(source, /status:\s*'captcha'/)
  assert.match(source, /active:\s*false/)
})

test('browser acquisition captures an html-compatible extraction snapshot before reusing latestSnapshot', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/fetch/acquisition/browser.ts'), 'utf8')

  assert.match(source, /safeExecuteJavaScript<BrowserPageSnapshot \| null>\(\s*win\.webContents,\s*BROWSER_EXTRACTION_SCRIPT/s)
  assert.match(source, /BROWSER_SCRIPT_TIMEOUT_MS = 4000/)
  assert.match(source, /latestSnapshot = extractionState/)
})

test('browser acquisition classifies readable-timeout failures as timeout state', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/fetch/acquisition/browser.ts'), 'utf8')

  assert.match(source, /did not become readable within/)
  assert.match(source, /includes\('did not become readable within'\)/)
})

test('browser acquisition never feeds a readiness-only snapshot into the downstream extractor', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/fetch/acquisition/browser.ts'), 'utf8')

  assert.match(source, /Browser fetch page became readable but HTML extraction did not succeed within/)
  assert.match(source, /if \(!hasHtmlSnapshot\(finalSnapshot\)\)/)
  assert.doesNotMatch(source, /const html = finalSnapshot\.html \|\| ''/)
})

test('browser view manager keeps separate snapshots for search and fetch', async () => {
  const { browserViewManager } = await import('../../../src/main/search/browser/BrowserViewManager.ts')

  browserViewManager.update({
    active: true,
    engine: 'bing',
    action: 'search',
    status: 'waiting',
    message: 'Waiting for search results',
    url: 'https://www.bing.com/search?q=chat2api',
  })
  browserViewManager.update('fetch', {
    active: true,
    engine: 'fetch',
    action: 'read',
    status: 'extracting',
    message: 'Readable DOM detected; extracting content',
    url: 'https://example.com/article',
  })

  const searchSnapshot = browserViewManager.getSnapshot('search')
  const fetchSnapshot = browserViewManager.getSnapshot('fetch')
  const defaultSnapshot = browserViewManager.getSnapshot()

  assert.equal(searchSnapshot.engine, 'bing')
  assert.equal(searchSnapshot.action, 'search')
  assert.equal(searchSnapshot.status, 'waiting')
  assert.equal(fetchSnapshot.engine, 'fetch')
  assert.equal(fetchSnapshot.action, 'read')
  assert.equal(fetchSnapshot.status, 'extracting')
  assert.equal(defaultSnapshot.engine, 'bing')
  assert.equal(defaultSnapshot.action, 'search')

  browserViewManager.update('search', { active: false, status: 'idle', message: undefined, url: undefined })
  browserViewManager.update('fetch', { active: false, status: 'idle', message: undefined, url: undefined })
})

test('search route keeps search browser-view reads isolated from fetch state', () => {
  const source = readFileSync(join(root, 'src/main/proxy/routes/search.ts'), 'utf8')

  assert.match(source, /browserViewManager\.getSnapshot\('search'\)/)
  assert.match(source, /ctx\.query\.source === 'fetch' \? 'fetch' : 'search'/)
})

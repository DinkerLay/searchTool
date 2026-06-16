import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

import { parseHTML } from 'linkedom'

const root = new URL('../../../', import.meta.url)

function loadModule(file, globals = {}) {
  const exportsList = Object.keys(globals.exportsShape || {})
  delete globals.exportsShape

  const source = readFileSync(new URL(file, root), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export function /gm, 'function ')
    .replace(/^export class /gm, 'class ')

  const transformed = stripTypeScriptTypes(source, { mode: 'strip' })

  const module = { exports: {} }
  const context = vm.createContext({
    module,
    exports: module.exports,
    URL,
    URLSearchParams,
    console,
    ...globals,
  })

  vm.runInContext(`${transformed}\nmodule.exports = { ${exportsList.join(', ')} };`, context, {
    filename: String(new URL(file, root)),
  })

  return module.exports
}

function loadDuckDuckGoSearchEngine() {
  return loadModule('src/main/search/engines/duckduckgo/engine.ts', {
    BaseBrowserSearchEngine: class {},
    exportsShape: { DuckDuckGoSearchEngine: true },
  }).DuckDuckGoSearchEngine
}

function loadSharedExtractor() {
  return loadModule('src/main/search/engines/sharedExtractor.ts', {
    exportsShape: { createGenericExtractorScript: true },
  }).createGenericExtractorScript
}

test('duckduckgo web search uses the main duckduckgo host with explicit query parameters', () => {
  const DuckDuckGoSearchEngine = loadDuckDuckGoSearchEngine()
  const engine = new DuckDuckGoSearchEngine()

  const searchUrl = new URL(engine.buildUrl('search', {
    text: 'Vite React TypeScript',
    lang: 'en-US',
    region: 'us',
    limit: 5,
    start: 0,
  }))

  assert.equal(searchUrl.hostname, 'duckduckgo.com')
  assert.equal(searchUrl.pathname, '/')
  assert.equal(searchUrl.searchParams.get('q'), 'Vite React TypeScript')
  assert.equal(searchUrl.searchParams.get('ia'), 'web')
  assert.equal(searchUrl.searchParams.get('t'), 'h')
  assert.equal(searchUrl.searchParams.get('kl'), 'us-en')
})

test('duckduckgo extractor fetch fallback keeps organic results and filters duckduckgo prompt cards', async () => {
  const createGenericExtractorScript = loadSharedExtractor()
  const fetchedHtml = `
    <!doctype html>
    <html>
      <body>
        <article data-testid="result">
          <h2>
            <a data-testid="result-title-a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fvite.dev%2Fguide%2F">
              Vite Guide
            </a>
          </h2>
          <div data-testid="result-snippet">Fast frontend tooling for modern web projects.</div>
          <a data-testid="result-extras-url-link">vite.dev</a>
        </article>

        <article data-testid="result">
          <h2>
            <a data-testid="result-title-a" href="https://duckduckgo.com/?q=site%3Avite.dev">
              Only include results for this site
            </a>
          </h2>
          <div data-testid="result-snippet">Only include results for this site</div>
        </article>

        <article data-testid="result">
          <h2>
            <a data-testid="result-title-a" href="https://duckduckgo.com/y.js?ad_domain=example.com">
              Sponsored result
            </a>
          </h2>
          <div data-testid="result-snippet">Report ad</div>
        </article>
      </body>
    </html>
  `

  const { document, window } = parseHTML('<!doctype html><html><body></body></html>')
  const script = createGenericExtractorScript('duckduckgo', 'search')
  const results = await vm.runInNewContext(script, {
    document,
    location: new URL('https://duckduckgo.com/?q=Vite+React+TypeScript&ia=web&t=h&kl=us-en'),
    URL,
    URLSearchParams,
    Set,
    decodeURIComponent,
    fetch: async (target, init) => {
      assert.equal(target, '/html/')
      assert.equal(init.method, 'POST')
      assert.equal(init.body, 'q=Vite+React+TypeScript&ia=web&t=h&kl=us-en')
      return {
        ok: true,
        url: 'https://duckduckgo.com/html/',
        text: async () => fetchedHtml,
      }
    },
    DOMParser: window.DOMParser,
  })

  const normalizedResults = JSON.parse(JSON.stringify(results))

  assert.deepEqual(normalizedResults, [{
    title: 'Vite Guide',
    url: 'https://vite.dev/guide/',
    snippet: 'Fast frontend tooling for modern web projects.',
    source: 'vite.dev',
  }])
})

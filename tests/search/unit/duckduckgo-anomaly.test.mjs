import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const root = new URL('../../../', import.meta.url)

function loadModule(file, globals = {}) {
  const exportsList = Object.keys(globals.exportsShape || {})
  delete globals.exportsShape

  const source = readFileSync(new URL(file, root), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export function /gm, 'function ')

  const transformed = stripTypeScriptTypes(source, { mode: 'strip' })
  const module = { exports: {} }
  const context = vm.createContext({
    module,
    exports: module.exports,
    URL,
    console,
    ...globals,
  })

  vm.runInContext(`${transformed}\nmodule.exports = { ${exportsList.join(', ')} };`, context, {
    filename: String(new URL(file, root)),
  })

  return module.exports
}

function loadAnomalyHelpers() {
  return loadModule('src/main/search/engines/duckduckgo/anomaly.ts', {
    exportsShape: {
      buildDuckDuckGoAnomalyProbeUrl: true,
      isDuckDuckGoAnomalyResponse: true,
    },
  })
}

test('duckduckgo anomaly probe reuses the query and locale from the search URL', () => {
  const { buildDuckDuckGoAnomalyProbeUrl } = loadAnomalyHelpers()

  const probeUrl = new URL(buildDuckDuckGoAnomalyProbeUrl('https://duckduckgo.com/?q=Vite+React+TypeScript&t=h&ia=web&kl=us-en'))
  assert.equal(probeUrl.hostname, 'links.duckduckgo.com')
  assert.equal(probeUrl.pathname, '/d.js')
  assert.equal(probeUrl.searchParams.get('q'), 'Vite React TypeScript')
  assert.equal(probeUrl.searchParams.get('l'), 'us-en')
  assert.equal(probeUrl.searchParams.get('ia'), 'web')
})

test('duckduckgo anomaly helper recognizes backend anomaly blocks', () => {
  const { isDuckDuckGoAnomalyResponse } = loadAnomalyHelpers()

  assert.equal(
    isDuckDuckGoAnomalyResponse("DDG.deep.anomalyDetectionBlock({q:'TypeScript news'})"),
    true,
  )
  assert.equal(
    isDuckDuckGoAnomalyResponse('<html><body>Bots use DuckDuckGo too. Human verification required.</body></html>'),
    true,
  )
  assert.equal(
    isDuckDuckGoAnomalyResponse('<html><body><article data-testid=\"result\">Normal result page</article></body></html>'),
    false,
  )
})

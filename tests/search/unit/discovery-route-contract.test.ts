import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('registers extension routes and compatibility aliases', () => {
  const source = readFileSync(join(root, 'src/extensions/discovery/main/routes/index.ts'), 'utf8')

  assert.match(source, /export function buildDiscoveryRouteList\(\): string\[\]/)
  assert.match(source, /'\/v1\/ext\/search\/:engine\/:action'/)
  assert.match(source, /'\/v1\/ext\/search\/mega\/:action'/)
  assert.match(source, /'\/v1\/ext\/ai-search'/)
  assert.match(source, /'\/v1\/ext\/fetch'/)
  assert.match(source, /'\/v1\/search\/ai'/)
})

test('main proxy routes index mounts discovery routes', () => {
  const source = readFileSync(join(root, 'src/main/proxy/routes/index.ts'), 'utf8')

  assert.match(source, /import discoveryRoutes from '\.\.\/\.\.\/\.\.\/extensions\/discovery\/main\/routes\/index\.ts'/)
  assert.match(source, /const additionalRoutes = discoveryRoutes/)
  assert.match(source, /export default \[/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('search route renders the shared Discovery workspace shell', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')
  const discoveryPage = readFileSync(join(root, 'src/extensions/discovery/renderer/pages/Discovery.tsx'), 'utf8')
  const searchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/SearchTab.tsx'), 'utf8')
  const aiSearchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/AiSearchTab.tsx'), 'utf8')
  const fetchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/FetchTab.tsx'), 'utf8')

  assert.match(searchPage, /return <Discovery/)
  assert.match(discoveryPage, /TabsTrigger value="search"/)
  assert.match(discoveryPage, /TabsTrigger value="ai-search"/)
  assert.match(discoveryPage, /TabsTrigger value="fetch"/)
  assert.match(searchTab, /export function SearchTab/)
  assert.match(aiSearchTab, /export function AiSearchTab/)
  assert.match(fetchTab, /export function FetchTab/)
})

test('discovery search page exposes model refresh and advanced search parameter controls', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')

  assert.match(searchPage, /Refresh models/)
  assert.match(searchPage, /unavailable/)
  assert.match(searchPage, /Language/)
  assert.match(searchPage, /Region/)
  assert.match(searchPage, /Date window/)
  assert.match(searchPage, /Site filter/)
  assert.match(searchPage, /File type/)
  assert.match(searchPage, /Timeout \(ms\)/)
})

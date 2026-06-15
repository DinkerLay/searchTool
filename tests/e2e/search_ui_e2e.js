#!/usr/bin/env node

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8')
}

function main() {
  const app = read('src/renderer/src/App.tsx')
  const sidebar = read('src/renderer/src/components/layout/Sidebar.tsx')
  const page = read('src/renderer/src/pages/Search.tsx')
  const en = read('src/renderer/src/i18n/locales/en-US.json')
  const zh = read('src/renderer/src/i18n/locales/zh-CN.json')

  assert.match(app, /path="\/search"/, 'Search route is not registered')
  assert.match(sidebar, /href: '\/search'/, 'Search nav item is not registered')
  assert.match(en, /"search": "Search"/, 'English nav translation is missing')
  assert.match(zh, /"search": "搜索"/, 'Chinese nav translation is missing')
  assert.match(page, /Discovery workspace/, 'Discovery workspace copy is missing')
  assert.match(page, /Browser View/, 'Browser View panel is missing')
  assert.match(page, /AI Search/, 'AI Search tab is missing')
  assert.match(page, /Fetch/, 'Fetch tab is missing')
  assert.match(page, /\/v1\/search\/ai/, 'AI Search backend API call is missing')
  assert.match(page, /\/v1\/ext\/fetch/, 'Fetch backend API call is missing')
  assert.match(page, /Provider/, 'Provider selection UI is missing')
  assert.match(page, /Selected provider/, 'Single provider option is missing')
  assert.match(page, /Refresh models/, 'Model refresh control is missing')
  assert.match(page, /\/v1\/search\/mega/, 'Mega search API call is missing')
  assert.match(page, /yandex/, 'Yandex engine is missing from Search page')
  assert.match(page, /ecosia/, 'Ecosia engine is missing from Search page')
  assert.match(page, /\/v1\/search\/browser-view\/status/, 'Browser View status polling is missing')
}

main()

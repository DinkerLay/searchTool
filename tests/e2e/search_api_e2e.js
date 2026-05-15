#!/usr/bin/env node

const assert = require('node:assert/strict')

const WEB_QUERIES = [
  'TypeScript decorators',
  'Electron BrowserWindow documentation',
  'OpenAI API streaming',
  'Vite React TypeScript',
  'Node.js URLSearchParams',
  'Chat2API GitHub',
  'Rust async runtime',
  '天气 API 示例',
  'TypeScript 泛型 教程',
  'Electron 托盘 应用',
]

function seededRandom(seed) {
  let value = 0
  for (const char of seed) value = (value * 31 + char.charCodeAt(0)) >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 0xffffffff
  }
}

function pick(pool, seed, name) {
  const random = seededRandom(`${seed}:${name}`)
  return pool[Math.floor(random() * pool.length)]
}

async function main() {
  const base = process.env.SEARCH_E2E_BASE_URL || 'http://127.0.0.1:8080'
  const seed = process.env.SEARCH_E2E_SEED || String(Date.now())
  const query = pick(WEB_QUERIES, seed, 'api')
  const engines = (process.env.SEARCH_E2E_ENGINES || 'bing,baidu,duckduckgo').split(',')
  console.log(JSON.stringify({ seed, query, engines }, null, 2))

  for (const engine of engines) {
    const url = `${base}/v1/search/${engine}/search?text=${encodeURIComponent(query)}&limit=5`
    const res = await fetch(url)
    const body = await res.json()
    if (!res.ok && engine === 'google' && body.reason === 'CAPTCHA') continue
    assert.equal(res.status, 200, `${engine} search failed: ${JSON.stringify(body)}`)
    assert.equal(body.query.text, query)
    assert.ok(Array.isArray(body.results))
  }

  const megaUrl = `${base}/v1/search/mega/search?text=${encodeURIComponent(query)}&engines=${engines.join(',')}&mode=balanced&dedupe=true&merge=true&limit=5`
  const megaRes = await fetch(megaUrl)
  const megaBody = await megaRes.json()
  assert.equal(megaRes.status, 200, `mega search failed: ${JSON.stringify(megaBody)}`)
  assert.ok(Array.isArray(megaBody.results))
  assert.ok(Array.isArray(megaBody.clusters))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})


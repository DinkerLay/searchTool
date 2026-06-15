import test from 'node:test'
import assert from 'node:assert/strict'

import { extractFetchContentFromHtml } from '../../../src/extensions/discovery/main/fetch/extractor.ts'

test('extracts readable markdown and metadata from article html', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>BrowserWindow | Electron</title>
        <meta property="og:site_name" content="Electron" />
        <meta name="author" content="OpenJS Foundation" />
        <meta property="article:published_time" content="2026-06-15T10:00:00Z" />
      </head>
      <body>
        <header>Navigation that should not appear</header>
        <main>
          <article>
            <h1>BrowserWindow</h1>
            <p>The <a href="/docs/latest/api/base-window">BaseWindow</a> class powers BrowserWindow.</p>
            <pre><code>const win = new BrowserWindow()</code></pre>
            <ul><li>Frameless windows</li><li>Modal windows</li></ul>
          </article>
        </main>
        <footer>Footer that should not appear</footer>
      </body>
    </html>
  `

  const extracted = extractFetchContentFromHtml({
    html,
    url: 'https://www.electronjs.org/docs/latest/api/browser-window',
    mode: 'readable',
    format: 'markdown',
    maxChars: 12000,
    includeLinks: true,
    includeImages: false,
  })

  assert.equal(extracted.title, 'BrowserWindow | Electron')
  assert.equal(extracted.site_name, 'Electron')
  assert.equal(extracted.byline, 'OpenJS Foundation')
  assert.equal(extracted.published_at, '2026-06-15T10:00:00Z')
  assert.match(extracted.markdown || '', /\[BaseWindow\]\(https:\/\/www\.electronjs\.org\/docs\/latest\/api\/base-window\)/)
  assert.match(extracted.markdown || '', /const win = new BrowserWindow\(\)/)
  assert.doesNotMatch(extracted.markdown || '', /Navigation that should not appear/)
  assert.doesNotMatch(extracted.markdown || '', /Footer that should not appear/)
  assert.ok((extracted.links || []).some((item) => item.url === 'https://www.electronjs.org/docs/latest/api/base-window'))
})

test('returns trimmed html when html format is requested', () => {
  const html = `
    <!doctype html>
    <html>
      <head><title>Example</title></head>
      <body><main><article><h1>Example</h1><p>Hello world</p></article></main></body>
    </html>
  `

  const extracted = extractFetchContentFromHtml({
    html,
    url: 'https://example.com/post',
    mode: 'readable',
    format: 'html',
    maxChars: 4000,
    includeLinks: true,
    includeImages: false,
  })

  assert.equal(extracted.title, 'Example')
  assert.ok(extracted.html)
  assert.match(extracted.html || '', /Hello world/)
  assert.doesNotMatch(extracted.html || '', /<script/i)
})

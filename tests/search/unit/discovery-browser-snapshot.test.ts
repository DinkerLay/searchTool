import test from 'node:test'
import assert from 'node:assert/strict'

import { parseHTML } from 'linkedom'

import { createBrowserExtractionSnapshot } from '../../../src/extensions/discovery/main/fetch/browserSnapshot.ts'

test('browser extraction snapshot includes text and html from open shadow roots', () => {
  const { document } = parseHTML(`
    <!doctype html>
    <html>
      <head><title>MSN</title></head>
      <body>
        <cp-article id="article-host"></cp-article>
      </body>
    </html>
  `)

  const host = document.getElementById('article-host') as HTMLElement
  const shadowRoot = host.attachShadow({ mode: 'open' })
  shadowRoot.innerHTML = `
    <article>
      <h1>George Conway vows to put Trump away for good</h1>
      <p>Democratic House candidate George Conway is pledging to pursue President Donald Trump's third impeachment.</p>
    </article>
  `

  const snapshot = createBrowserExtractionSnapshot(document)

  assert.equal(snapshot.readyState, '')
  assert.match(snapshot.text, /George Conway vows to put Trump away for good/)
  assert.match(snapshot.text, /third impeachment/)
  assert.ok(snapshot.textLength > 120)
  assert.match(snapshot.html, /George Conway vows to put Trump away for good/)
  assert.match(snapshot.html, /third impeachment/)
})

test('browser extraction snapshot can skip html serialization while keeping shadow-root text', () => {
  const { document } = parseHTML(`
    <!doctype html>
    <html>
      <body>
        <article-shell id="shadow-host"></article-shell>
      </body>
    </html>
  `)

  const host = document.getElementById('shadow-host') as HTMLElement
  const shadowRoot = host.attachShadow({ mode: 'open' })
  shadowRoot.innerHTML = `
    <section>
      <p>Rendered article text is available before the full page load completes.</p>
    </section>
  `

  const snapshot = createBrowserExtractionSnapshot(document, { includeHtml: false })

  assert.equal(snapshot.html, '')
  assert.match(snapshot.text, /Rendered article text is available before the full page load completes/)
  assert.ok(snapshot.textLength >= 40)
})

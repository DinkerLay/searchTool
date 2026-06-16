import test from 'node:test'
import assert from 'node:assert/strict'

import { extractFetchContentFromHtml } from '../../../src/extensions/discovery/main/fetch/extractor.ts'
import { matchSiteRule } from '../../../src/extensions/discovery/main/fetch/sites/index.ts'

test('matches MSN site rule for msn article hosts', () => {
  const rule = matchSiteRule(new URL('https://www.msn.com/en-us/news/politics/example/ar-AA123'))
  assert.equal(rule?.id, 'msn')
})

test('extractor applies MSN metadata recovery for rehosted source links', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Rehosted story</title>
        <meta property="og:site_name" content="MSN" />
      </head>
      <body>
        <main>
          <article>
            <p>From FOX News</p>
            <a href="https://www.foxnews.com/politics/story-slug">Original article from FOX News</a>
            <p>Body paragraph one.</p>
            <p>Body paragraph two.</p>
          </article>
        </main>
      </body>
    </html>
  `

  const extracted = extractFetchContentFromHtml({
    html,
    url: 'https://www.msn.com/en-us/news/politics/example/ar-AA123',
    mode: 'readable',
    format: 'markdown',
    maxChars: 12000,
    includeLinks: true,
    includeImages: false,
  })

  assert.equal(extracted.site_name, 'MSN')
  assert.equal(extracted.publisher, 'Fox News')
  assert.equal(extracted.original_source_url, 'https://www.foxnews.com/politics/story-slug')
})

test('extractor prefers an external canonical URL for MSN rehosted stories', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>George Conway vows to put Trump away for good</title>
        <meta property="og:site_name" content="MSN" />
        <link rel="canonical" href="https://www.foxnews.com/politics/george-conway-vows-put-trump-away-good-bid-congress" />
      </head>
      <body>
        <main>
          <article>
            <p>Continue reading</p>
            <p>More for You</p>
            <p>Body paragraph one.</p>
            <p>Body paragraph two.</p>
          </article>
        </main>
      </body>
    </html>
  `

  const extracted = extractFetchContentFromHtml({
    html,
    url: 'https://www.msn.com/en-us/news/politics/example/ar-AA123',
    mode: 'readable',
    format: 'markdown',
    maxChars: 12000,
    includeLinks: true,
    includeImages: false,
  })

  assert.equal(
    extracted.original_source_url,
    'https://www.foxnews.com/politics/george-conway-vows-put-trump-away-good-bid-congress',
  )
  assert.equal(extracted.publisher, 'Fox News')
})

test('extractor infers MSN original source and publisher from article links when canonical metadata is absent', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>George Conway vows to put Trump away for good</title>
        <meta property="og:site_name" content="MSN" />
      </head>
      <body>
        <main>
          <article>
            <p>Body paragraph one.</p>
            <p>Body paragraph two.</p>
            <a href="https://www.foxnews.com/category/person/donald-trump">Donald Trump's</a>
            <a href="https://www.foxnews.com/politics/george-conway-vows-put-trump-away-good-bid-congress">George Conway vows to put Trump away for good</a>
          </article>
        </main>
      </body>
    </html>
  `

  const extracted = extractFetchContentFromHtml({
    html,
    url: 'https://www.msn.com/en-us/news/politics/example/ar-AA123',
    mode: 'readable',
    format: 'markdown',
    maxChars: 12000,
    includeLinks: true,
    includeImages: false,
  })

  assert.equal(
    extracted.original_source_url,
    'https://www.foxnews.com/politics/george-conway-vows-put-trump-away-good-bid-congress',
  )
  assert.equal(extracted.publisher, 'Fox News')
})

test('matches CNN site rule for cnn hosts', () => {
  const rule = matchSiteRule(new URL('https://www.cnn.com/2026/06/16/politics/story/index.html'))
  assert.equal(rule?.id, 'cnn')
  assert.deepEqual(rule?.interactionHints || [], [])
})

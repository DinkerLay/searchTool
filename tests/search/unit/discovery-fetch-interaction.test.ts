import test from 'node:test'
import assert from 'node:assert/strict'

import { runInteractionPolicies } from '../../../src/extensions/discovery/main/fetch/interaction/index.ts'
import { detectContinueReadingTargets } from '../../../src/extensions/discovery/main/fetch/interaction/continueReading.ts'

function createSnapshot(overrides: Partial<{
  readyState: string
  href: string
  title: string
  contentType: string
  text: string
  html: string
}> = {}) {
  const text = overrides.text || ''

  return {
    readyState: overrides.readyState || 'interactive',
    href: overrides.href || 'https://example.com/article',
    title: overrides.title || 'Example article',
    contentType: overrides.contentType || 'text/html',
    text,
    textLength: text.length,
    html: overrides.html || '',
  }
}

test('detects generic continue-reading style buttons', () => {
  const html = `
    <button>Continue reading</button>
    <button>Read more</button>
    <button>Expand</button>
  `

  const targets = detectContinueReadingTargets(html)
  assert.deepEqual(targets, ['Continue reading', 'Read more', 'Expand'])
})

test('runs relevant interaction policies and records action labels', async () => {
  const clicked: string[] = []

  const actions = await runInteractionPolicies(
    createSnapshot({
      text: 'Please accept cookies to continue reading the article.',
      html: '<button>Accept all</button><button>Continue reading</button>',
    }),
    {
      clickMatchingText: async (labels) => {
        const matches = labels.filter(label => ['Accept all', 'Continue reading'].includes(label))
        clicked.push(...matches)
        return matches
      },
      clickSelectors: async () => [],
      scrollViewport: async () => false,
      wait: async () => undefined,
    },
  )

  assert.deepEqual(clicked, ['Continue reading', 'Accept all'])
  assert.deepEqual(actions, ['interact:continue-reading', 'interact:cookie-consent'])
})

test('allows site hints to trigger lazy scroll conservatively', async () => {
  let scrollCalls = 0

  const actions = await runInteractionPolicies(
    createSnapshot({
      text: 'Short preview.',
      html: '<article><p>Short preview.</p></article>',
    }),
    {
      clickMatchingText: async () => [],
      clickSelectors: async () => [],
      scrollViewport: async () => {
        scrollCalls += 1
        return true
      },
      wait: async () => undefined,
    },
    {
      hints: ['lazy-scroll'],
    },
  )

  assert.equal(scrollCalls, 1)
  assert.deepEqual(actions, ['interact:lazy-scroll'])
})

test('does not permanently mark a policy as executed when it failed to act', async () => {
  const executedPolicyIds = new Set<string>()
  let clickAttempts = 0

  const firstActions = await runInteractionPolicies(
    createSnapshot({
      text: 'Continue reading to see the full article.',
      html: '<button>Continue reading</button>',
    }),
    {
      clickMatchingText: async () => {
        clickAttempts += 1
        return []
      },
      clickSelectors: async () => [],
      scrollViewport: async () => false,
      wait: async () => undefined,
    },
    {
      executedPolicyIds,
    },
  )

  assert.deepEqual(firstActions, [])
  assert.equal(clickAttempts, 1)
  assert.equal(executedPolicyIds.has('continue-reading'), false)

  const secondActions = await runInteractionPolicies(
    createSnapshot({
      text: 'Continue reading to see the full article.',
      html: '<button>Continue reading</button>',
    }),
    {
      clickMatchingText: async () => {
        clickAttempts += 1
        return ['Continue reading']
      },
      clickSelectors: async () => [],
      scrollViewport: async () => false,
      wait: async () => undefined,
    },
    {
      executedPolicyIds,
    },
  )

  assert.equal(clickAttempts, 2)
  assert.deepEqual(secondActions, ['interact:continue-reading'])
  assert.equal(executedPolicyIds.has('continue-reading'), true)
})

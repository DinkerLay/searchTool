import type { BrowserPageSnapshot } from '../browserSnapshot.ts'

import { continueReadingInteraction } from './continueReading.ts'
import { cookieConsentInteraction } from './cookieConsent.ts'
import { lazyScrollInteraction } from './lazyScroll.ts'

export interface BrowserInteractionContext {
  clickMatchingText(labels: readonly string[]): Promise<string[]>
  clickSelectors(selectors: readonly string[]): Promise<string[]>
  scrollViewport(): Promise<boolean>
  wait?(timeoutMs?: number): Promise<void>
}

interface InteractionPolicy {
  id: string
  applies(snapshot: BrowserPageSnapshot): boolean
  run(ctx: BrowserInteractionContext): Promise<boolean>
}

interface RunInteractionPoliciesOptions {
  hints?: readonly string[]
  executedPolicyIds?: Set<string>
}

const INTERACTION_POLICIES: readonly InteractionPolicy[] = [
  continueReadingInteraction,
  cookieConsentInteraction,
  lazyScrollInteraction,
]

export async function runInteractionPolicies(
  snapshot: BrowserPageSnapshot,
  ctx: BrowserInteractionContext,
  options: RunInteractionPoliciesOptions = {},
): Promise<string[]> {
  const hints = new Set(options.hints || [])
  const executedPolicyIds = options.executedPolicyIds || new Set<string>()
  const actions: string[] = []

  for (const policy of INTERACTION_POLICIES) {
    if (executedPolicyIds.has(policy.id)) {
      continue
    }

    const hinted = hints.has(policy.id)
    if (!hinted && !policy.applies(snapshot)) {
      continue
    }

    const didRun = await policy.run(ctx)

    if (!didRun) {
      continue
    }

    executedPolicyIds.add(policy.id)
    actions.push(`interact:${policy.id}`)
    if (ctx.wait) {
      await ctx.wait(400)
    }
  }

  return actions
}

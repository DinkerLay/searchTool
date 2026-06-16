const COOKIE_CONSENT_LABELS = [
  'Accept all',
  'Accept cookies',
  'Accept',
  'I agree',
  'Agree',
  'Allow all',
] as const

const COOKIE_CONSENT_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '[data-testid="accept-all"]',
  '[aria-label="Accept all"]',
] as const

export const cookieConsentInteraction = {
  id: 'cookie-consent',
  applies(snapshot: { text?: string; html?: string }): boolean {
    return /cookie|consent|privacy choices|gdpr/i.test(`${snapshot.text || ''}\n${snapshot.html || ''}`)
  },
  async run(ctx: {
    clickMatchingText: (labels: readonly string[]) => Promise<string[]>
    clickSelectors: (selectors: readonly string[]) => Promise<string[]>
  }): Promise<boolean> {
    const clickedSelectors = await ctx.clickSelectors(COOKIE_CONSENT_SELECTORS)
    if (clickedSelectors.length > 0) {
      return true
    }

    const clickedLabels = await ctx.clickMatchingText(COOKIE_CONSENT_LABELS)
    return clickedLabels.length > 0
  },
}

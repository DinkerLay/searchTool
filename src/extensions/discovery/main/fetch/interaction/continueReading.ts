const CONTINUE_READING_LABELS = [
  'Continue reading',
  'Read more',
  'Show more',
  'Expand',
] as const

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function detectContinueReadingTargets(content: string): string[] {
  const haystack = content || ''

  return CONTINUE_READING_LABELS.filter((label) => {
    const pattern = new RegExp(`\\b${escapeRegExp(label)}\\b`, 'i')
    return pattern.test(haystack)
  })
}

export const continueReadingInteraction = {
  id: 'continue-reading',
  applies(snapshot: { text?: string; html?: string }): boolean {
    return detectContinueReadingTargets(`${snapshot.text || ''}\n${snapshot.html || ''}`).length > 0
  },
  async run(ctx: {
    clickMatchingText: (labels: readonly string[]) => Promise<string[]>
  }): Promise<boolean> {
    const clicked = await ctx.clickMatchingText(CONTINUE_READING_LABELS)
    return clicked.length > 0
  },
}

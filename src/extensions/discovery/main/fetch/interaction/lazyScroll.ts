export const lazyScrollInteraction = {
  id: 'lazy-scroll',
  applies(snapshot: { textLength: number; html?: string }): boolean {
    return snapshot.textLength < 400
      && /<article|loading=["']lazy|lazyload|lazy-load|data-lazy|infinite-scroll/i.test(snapshot.html || '')
  },
  async run(ctx: {
    scrollViewport: () => Promise<boolean>
  }): Promise<boolean> {
    return ctx.scrollViewport()
  },
}

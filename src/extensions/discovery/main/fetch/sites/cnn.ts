export const cnnSiteRule = {
  id: 'cnn',
  interactionHints: [] as string[],
  matches(url: URL): boolean {
    return /(^|\.)cnn\.com$/i.test(url.hostname)
  },
}

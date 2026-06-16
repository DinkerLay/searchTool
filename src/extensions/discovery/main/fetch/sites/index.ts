import type { DiscoveryFetchResponse } from '../contracts.ts'

import { cnnSiteRule } from './cnn.ts'
import { msnSiteRule } from './msn.ts'

export interface FetchSiteRule {
  id: string
  interactionHints?: string[]
  qualityThreshold?: number
  matches(url: URL): boolean
  extractMetadata?(args: {
    document: Document
    url: URL
  }): Partial<DiscoveryFetchResponse>
}

const SITE_RULES: readonly FetchSiteRule[] = [
  msnSiteRule,
  cnnSiteRule,
]

export function matchSiteRule(url: URL | string): FetchSiteRule | null {
  const targetUrl = url instanceof URL ? url : new URL(url)
  return SITE_RULES.find((rule) => rule.matches(targetUrl)) || null
}

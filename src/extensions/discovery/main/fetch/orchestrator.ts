import type { CaptchaEnvelope } from '../../shared/captcha.ts'
import { normalizeActionsTaken, normalizeFetchQuality, type DiscoveryFetchResponse } from './contracts.ts'
import type { DiscoveryHttpAcquisitionResult } from './acquisition/http.ts'
import { scoreExtractionQuality } from './quality.ts'
import { shouldFallbackToBrowser, type DiscoveryFetchRequest } from './request.ts'
import { matchSiteRule } from './sites/index.ts'

export interface FetchPipelineDeps {
  acquireHttp?: (request: DiscoveryFetchRequest) => Promise<DiscoveryHttpAcquisitionResult>
  acquireBrowser?: (request: DiscoveryFetchRequest) => Promise<DiscoveryFetchResponse | CaptchaEnvelope>
}

function isCaptchaEnvelope(value: unknown): value is CaptchaEnvelope {
  return Boolean(value && typeof value === 'object' && 'reason' in value && (value as { reason?: string }).reason === 'captcha_required')
}

function finalizeFetchResponse(response: DiscoveryFetchResponse, extraActions: readonly string[] = []): DiscoveryFetchResponse {
  const actionsTaken = normalizeActionsTaken([
    ...extraActions,
    ...(response.actions_taken || []),
  ])
  const quality = response.quality ? normalizeFetchQuality(response.quality) : undefined

  if (!actionsTaken.length && !quality) {
    return { ...response }
  }

  return {
    ...response,
    actions_taken: actionsTaken.length > 0 ? actionsTaken : undefined,
    quality,
  }
}

function scoreFetchResponseQuality(response: DiscoveryFetchResponse) {
  return scoreExtractionQuality({
    title: response.title,
    text: response.text,
    markdown: response.markdown,
    links: response.links,
    publisher: response.publisher,
    original_source_url: response.original_source_url,
  })
}

async function resolveAcquireHttp(deps: FetchPipelineDeps): Promise<NonNullable<FetchPipelineDeps['acquireHttp']>> {
  return deps.acquireHttp || (await import('./acquisition/http.ts')).acquireFetchViaHttp
}

async function resolveAcquireBrowser(deps: FetchPipelineDeps): Promise<NonNullable<FetchPipelineDeps['acquireBrowser']>> {
  return deps.acquireBrowser || (await import('./acquisition/browser.ts')).acquireFetchViaBrowser
}

export async function runFetchPipeline(
  request: DiscoveryFetchRequest,
  deps: FetchPipelineDeps = {},
): Promise<DiscoveryFetchResponse | CaptchaEnvelope> {
  const acquireHttp = await resolveAcquireHttp(deps)
  const httpResult = await acquireHttp(request)

  if (isCaptchaEnvelope(httpResult)) {
    return httpResult
  }

  const httpResponse = {
    ...httpResult.extracted,
    quality: scoreFetchResponseQuality(httpResult.extracted),
  }
  const httpActions = normalizeActionsTaken(httpResponse.actions_taken || [])
  const siteRule = matchSiteRule(httpResponse.final_url || request.url)
  const qualityThreshold = siteRule?.qualityThreshold || 0.6
  const shouldUseBrowserByHeuristic = shouldFallbackToBrowser({
    render: request.render,
    contentType: httpResult.contentType,
    textLength: httpResponse.text?.length || 0,
    html: httpResult.rawHtml,
  })
  const hasShellLikeQuality = httpResponse.quality?.signals.includes('shell-like') || false
  const shouldUseBrowserByQuality = request.render === 'auto'
    && (!httpResult.contentType || httpResult.contentType.toLowerCase().includes('html'))
    && (
      hasShellLikeQuality
      || (httpResponse.text?.length || 0) < 800
    )
    && (httpResponse.quality?.score || 0) < qualityThreshold
  const shouldUseBrowser = request.render === 'browser' || shouldUseBrowserByHeuristic || shouldUseBrowserByQuality

  if (!shouldUseBrowser) {
    return finalizeFetchResponse(httpResponse)
  }

  const acquireBrowser = await resolveAcquireBrowser(deps)
  const browserResult = await acquireBrowser(request)
  if (isCaptchaEnvelope(browserResult)) {
    return browserResult
  }

  const browserResponse = {
    ...browserResult,
    quality: scoreFetchResponseQuality(browserResult),
  }
  const browserEscalationActions = request.render === 'auto' ? ['fallback:browser'] : []
  return finalizeFetchResponse(browserResponse, [...httpActions, ...browserEscalationActions])
}

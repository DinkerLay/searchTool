import type { CaptchaEnvelope } from '../../shared/captcha.ts'
import { normalizeActionsTaken, type DiscoveryFetchResponse } from './contracts.ts'
import type { DiscoveryHttpAcquisitionResult } from './acquisition/http.ts'
import { shouldFallbackToBrowser, type DiscoveryFetchRequest } from './request.ts'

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

  if (!actionsTaken.length) {
    return { ...response }
  }

  return {
    ...response,
    actions_taken: actionsTaken,
  }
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

  const httpActions = normalizeActionsTaken(httpResult.extracted.actions_taken || [])
  const shouldUseBrowser = shouldFallbackToBrowser({
    render: request.render,
    contentType: httpResult.contentType,
    textLength: httpResult.extracted.text?.length || 0,
    html: httpResult.rawHtml,
  })

  if (!shouldUseBrowser) {
    return finalizeFetchResponse(httpResult.extracted)
  }

  const acquireBrowser = await resolveAcquireBrowser(deps)
  const browserResult = await acquireBrowser(request)
  if (isCaptchaEnvelope(browserResult)) {
    return browserResult
  }

  const browserEscalationActions = request.render === 'auto' ? ['fallback:browser'] : []
  return finalizeFetchResponse(browserResult, [...httpActions, ...browserEscalationActions])
}

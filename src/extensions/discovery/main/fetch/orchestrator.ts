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

async function resolvePipelineDeps(deps: FetchPipelineDeps): Promise<Required<FetchPipelineDeps>> {
  const acquireHttp = deps.acquireHttp || (await import('./acquisition/http.ts')).acquireFetchViaHttp
  const acquireBrowser = deps.acquireBrowser || (await import('./acquisition/browser.ts')).acquireFetchViaBrowser
  return {
    acquireHttp,
    acquireBrowser,
  }
}

export async function runFetchPipeline(
  request: DiscoveryFetchRequest,
  deps: FetchPipelineDeps = {},
): Promise<DiscoveryFetchResponse | CaptchaEnvelope> {
  const pipelineDeps = await resolvePipelineDeps(deps)
  const httpResult = await pipelineDeps.acquireHttp(request)

  if (isCaptchaEnvelope(httpResult)) {
    return httpResult
  }

  const shouldUseBrowser = shouldFallbackToBrowser({
    render: request.render,
    contentType: httpResult.contentType,
    textLength: httpResult.extracted.text?.length || 0,
    html: httpResult.rawHtml,
  })

  if (!shouldUseBrowser) {
    return finalizeFetchResponse(httpResult.extracted)
  }

  const browserResult = await pipelineDeps.acquireBrowser(request)
  if (isCaptchaEnvelope(browserResult)) {
    return browserResult
  }

  return finalizeFetchResponse(browserResult, ['fallback:browser'])
}

import { session } from 'electron'

import { hasCaptchaText } from '../../../../../main/search/browser/waiters.ts'
import { buildCaptchaEnvelope, type CaptchaEnvelope } from '../../../shared/captcha.ts'
import type { DiscoveryFetchResponse } from '../contracts.ts'
import { extractFetchContentFromHtml } from '../extractor.ts'
import type { DiscoveryFetchRequest } from '../request.ts'

export const DISCOVERY_FETCH_HTTP_PARTITION = 'persist:discovery-fetch-http'
export const DISCOVERY_FETCH_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

export interface DiscoveryHttpAcquisitionSuccess {
  rawHtml: string
  contentType: string
  extracted: DiscoveryFetchResponse
}

export type DiscoveryHttpAcquisitionResult = DiscoveryHttpAcquisitionSuccess | CaptchaEnvelope

export async function acquireFetchViaHttp(request: DiscoveryFetchRequest): Promise<DiscoveryHttpAcquisitionResult> {
  const fetchSession = session.fromPartition(DISCOVERY_FETCH_HTTP_PARTITION)
  await fetchSession.setProxy({ mode: request.proxyMode === 'none' ? 'direct' : 'system' })

  const response = await fetchSession.fetch(request.url, {
    method: 'GET',
    headers: {
      'user-agent': DISCOVERY_FETCH_USER_AGENT,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  })

  const finalUrl = response.url || request.url
  const contentType = response.headers.get('content-type') || ''
  const rawHtml = await response.text()

  if (hasCaptchaText(`${finalUrl}\n${rawHtml}`)) {
    return buildCaptchaEnvelope({
      engine: 'fetch',
      action: 'read',
      verifyUrl: finalUrl,
      verifyPartition: DISCOVERY_FETCH_HTTP_PARTITION,
      verifyProxyMode: request.proxyMode,
      message: 'Human verification required before the page content can be fetched.',
    })
  }

  const parsed = extractFetchContentFromHtml({
    html: rawHtml,
    url: finalUrl,
    mode: request.mode,
    format: request.format,
    maxChars: request.maxChars,
    includeLinks: request.includeLinks,
    includeImages: request.includeImages,
  })

  return {
    rawHtml,
    contentType,
    extracted: {
      ok: true,
      url: request.url,
      final_url: finalUrl,
      content_type: contentType,
      fetch_method: 'http',
      actions_taken: ['acquire:http'],
      ...parsed,
    },
  }
}

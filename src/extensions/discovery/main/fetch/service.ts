import type { CaptchaEnvelope } from '../../shared/captcha.ts'
import type { DiscoveryFetchResponse } from './contracts.ts'
import { runFetchPipeline } from './orchestrator.ts'
import type { DiscoveryFetchRequest } from './request.ts'

export class DiscoveryFetchService {
  async fetch(request: DiscoveryFetchRequest): Promise<DiscoveryFetchResponse | CaptchaEnvelope> {
    return runFetchPipeline(request)
  }
}

export const discoveryFetchService = new DiscoveryFetchService()

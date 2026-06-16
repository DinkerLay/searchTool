import Router from '@koa/router'
import { storeManager } from '../../../../main/store/store'
import type { RequestLogEntry } from '../../../../main/store/types'
import { normalizeDiscoveryFetchRequest } from '../fetch/request'
import { discoveryFetchService } from '../fetch/service'

const router = new Router({ prefix: '/v1/ext' })

function inferFetchMethodFromVerificationPartition(partition?: string): 'http' | 'browser' | undefined {
  if (!partition) return undefined
  if (partition.includes('fetch-browser')) return 'browser'
  if (partition.includes('fetch-http')) return 'http'
  return undefined
}

function recordFetchRequestLog(args: {
  startedAt: number
  request: ReturnType<typeof normalizeDiscoveryFetchRequest>
  status: 'success' | 'error'
  statusCode: number
  responseBody: Record<string, unknown>
  errorMessage?: string
}): void {
  const latency = Date.now() - args.startedAt
  const response = args.responseBody
  const isCaptcha = response?.reason === 'captcha_required'
  const finalFetchMethod = typeof response.fetch_method === 'string'
    ? response.fetch_method
    : inferFetchMethodFromVerificationPartition(typeof response.verify_partition === 'string' ? response.verify_partition : undefined)

  const discoveryDetails: Record<string, unknown> = {
    url: args.request.url,
    selectedRenderStrategy: args.request.render,
    finalFetchMethod,
    actionsTaken: Array.isArray(response.actions_taken) ? response.actions_taken : [],
    verificationDetected: isCaptcha,
    originalSourceDetected: Boolean(response.original_source_url),
    qualityScore: typeof response.quality === 'object' && response.quality && typeof response.quality.score === 'number'
      ? response.quality.score
      : 0,
  }

  const entry: Omit<RequestLogEntry, 'id'> = {
    timestamp: args.startedAt,
    status: args.status,
    statusCode: args.statusCode,
    method: 'POST',
    url: '/v1/ext/fetch',
    model: 'fetch',
    actualModel: finalFetchMethod || args.request.render,
    requestBody: JSON.stringify(args.request),
    userInput: args.request.url,
    responseStatus: args.statusCode,
    responseBody: JSON.stringify(args.responseBody),
    responsePreview: typeof response.markdown === 'string'
      ? response.markdown
      : typeof response.text === 'string'
        ? response.text
        : typeof response.message === 'string'
          ? response.message
          : undefined,
    latency,
    isStream: false,
    errorMessage: args.errorMessage,
    details: {
      discovery: discoveryDetails,
    },
  }

  storeManager.addRequestLog(entry)
}

router.post('/fetch', async (ctx) => {
  const startedAt = Date.now()
  try {
    const request = normalizeDiscoveryFetchRequest(ctx.request.body)
    const response = await discoveryFetchService.fetch(request)
    if ('reason' in response && response.reason === 'captcha_required') {
      ctx.status = 409
      ctx.body = response
      recordFetchRequestLog({
        startedAt,
        request,
        status: 'success',
        statusCode: ctx.status,
        responseBody: response,
      })
      return
    }
    ctx.status = 200
    ctx.body = response
    recordFetchRequestLog({
      startedAt,
      request,
      status: 'success',
      statusCode: ctx.status,
      responseBody: response,
    })
  } catch (error) {
    ctx.status = 400
    ctx.body = {
      error: 'invalid_request',
      message: error instanceof Error ? error.message : String(error),
    }
  }
})

export default router

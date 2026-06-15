import Router from '@koa/router'
import { normalizeDiscoveryFetchRequest } from '../fetch/request'
import { discoveryFetchService } from '../fetch/service'

const router = new Router({ prefix: '/v1/ext' })

router.post('/fetch', async (ctx) => {
  try {
    const request = normalizeDiscoveryFetchRequest(ctx.request.body)
    const response = await discoveryFetchService.fetch(request)
    if ('reason' in response && response.reason === 'captcha_required') {
      ctx.status = 409
      ctx.body = response
      return
    }
    ctx.status = 200
    ctx.body = response
  } catch (error) {
    ctx.status = 400
    ctx.body = {
      error: 'invalid_request',
      message: error instanceof Error ? error.message : String(error),
    }
  }
})

export default router

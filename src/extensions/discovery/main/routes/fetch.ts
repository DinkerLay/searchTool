import Router from '@koa/router'

const router = new Router({ prefix: '/v1/ext' })

router.post('/fetch', async (ctx) => {
  ctx.status = 501
  ctx.body = {
    error: 'not_implemented',
    code: 501,
    message: 'Discovery fetch route is registered but not implemented yet.',
  }
})

export default router

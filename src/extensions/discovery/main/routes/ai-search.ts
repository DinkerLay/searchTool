import Router from '@koa/router'

import { handleAiSearchRoute } from '../../../../main/proxy/routes/search.ts'

const router = new Router({ prefix: '/v1/ext' })

router.post('/ai-search', handleAiSearchRoute)

export default router

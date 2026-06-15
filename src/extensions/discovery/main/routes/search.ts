import Router from '@koa/router'

import {
  handleEngineSearchRoute,
  handleMegaSearchRoute,
  handleSearchBrowserViewStatus,
  handleSearchCacheStats,
  handleSearchCircuitBreakers,
  handleSearchMegaEngines,
  handleSearchRecentLogs,
  handleSearchStats,
} from '../../../../main/proxy/routes/search.ts'

const router = new Router({ prefix: '/v1/ext/search' })

router.get('/mega/engines', handleSearchMegaEngines)
router.get('/stats', handleSearchStats)
router.get('/stats/cache', handleSearchCacheStats)
router.get('/stats/circuit-breakers', handleSearchCircuitBreakers)
router.get('/browser-view/status', handleSearchBrowserViewStatus)
router.get('/logs/recent', handleSearchRecentLogs)
router.get('/mega/:action', handleMegaSearchRoute)
router.get('/:engine/:action', handleEngineSearchRoute)

export default router

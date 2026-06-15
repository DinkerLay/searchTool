import searchRouter from './search.ts'
import aiSearchRouter from './ai-search.ts'
import fetchRouter from './fetch.ts'

export function buildDiscoveryRouteList(): string[] {
  return [
    '/v1/ext/search/:engine/:action',
    '/v1/ext/search/mega/:action',
    '/v1/ext/ai-search',
    '/v1/ext/fetch',
    '/v1/search/ai',
  ]
}

const discoveryRoutes = [
  searchRouter,
  aiSearchRouter,
  fetchRouter,
]

export default discoveryRoutes

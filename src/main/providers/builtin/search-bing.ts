import type { BuiltinProviderConfig } from '../../store/types'

export const searchBingConfig: BuiltinProviderConfig = {
  id: 'search-bing',
  name: 'Bing Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://www.bing.com',
  headers: {},
  enabled: true,
  description: 'Traditional web and news search powered by the Chat2API Electron browser runner',
  supportedModels: ['bing-search', 'bing-news'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'bing',
    supportedActions: ['search', 'news'],
    defaultLang: 'en-US',
    defaultRegion: 'us',
    timeoutMs: 30000,
    cacheTtlMs: 300000,
    proxyMode: 'system',
    useBrowserProfile: true,
  },
  credentialFields: [],
}

export default searchBingConfig

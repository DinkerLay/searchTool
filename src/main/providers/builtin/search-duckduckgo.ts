import type { BuiltinProviderConfig } from '../../store/types'

export const searchDuckDuckGoConfig: BuiltinProviderConfig = {
  id: 'search-duckduckgo',
  name: 'DuckDuckGo Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://duckduckgo.com',
  headers: {},
  enabled: true,
  description: 'Traditional DuckDuckGo web and news search powered by the Chat2API Electron browser runner',
  supportedModels: ['duckduckgo-search', 'duckduckgo-news'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'duckduckgo',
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

export default searchDuckDuckGoConfig

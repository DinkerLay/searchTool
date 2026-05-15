import type { BuiltinProviderConfig } from '../../store/types'

export const searchDuckDuckGoConfig: BuiltinProviderConfig = {
  id: 'search-duckduckgo',
  name: 'DuckDuckGo Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://duckduckgo.com',
  headers: {},
  enabled: true,
  description: 'Traditional DuckDuckGo web search powered by the Chat2API Electron browser runner',
  supportedModels: ['duckduckgo-search'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'duckduckgo',
    supportedActions: ['search'],
    defaultLang: 'en-US',
    timeoutMs: 30000,
    cacheTtlMs: 300000,
    useBrowserProfile: true,
  },
  credentialFields: [],
}

export default searchDuckDuckGoConfig

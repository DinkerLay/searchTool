import type { BuiltinProviderConfig } from '../../store/types'

export const searchGoogleConfig: BuiltinProviderConfig = {
  id: 'search-google',
  name: 'Google Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://www.google.com',
  headers: {},
  enabled: true,
  description: 'Traditional Google web and news search powered by the Chat2API Electron browser runner',
  supportedModels: ['google-search', 'google-news'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'google',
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

export default searchGoogleConfig

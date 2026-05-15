import type { BuiltinProviderConfig } from '../../store/types'

export const searchEcosiaConfig: BuiltinProviderConfig = {
  id: 'search-ecosia',
  name: 'Ecosia Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://www.ecosia.org',
  headers: {},
  enabled: true,
  description: 'Traditional Ecosia web search powered by the Chat2API Electron browser runner',
  supportedModels: ['ecosia-search'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'ecosia',
    supportedActions: ['search'],
    defaultLang: 'en-US',
    defaultRegion: 'us',
    timeoutMs: 30000,
    cacheTtlMs: 300000,
    proxyMode: 'system',
    useBrowserProfile: true,
  },
  credentialFields: [],
}

export default searchEcosiaConfig

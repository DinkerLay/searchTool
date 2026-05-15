import type { BuiltinProviderConfig } from '../../store/types'

export const searchYandexConfig: BuiltinProviderConfig = {
  id: 'search-yandex',
  name: 'Yandex Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://www.yandex.com',
  headers: {},
  enabled: true,
  description: 'Traditional Yandex web search powered by the Chat2API Electron browser runner',
  supportedModels: ['yandex-search'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'yandex',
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

export default searchYandexConfig

import type { BuiltinProviderConfig } from '../../store/types'

export const searchBaiduConfig: BuiltinProviderConfig = {
  id: 'search-baidu',
  name: 'Baidu Search',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://www.baidu.com',
  headers: {},
  enabled: true,
  description: 'Traditional Baidu web and news search powered by the Chat2API Electron browser runner',
  supportedModels: ['baidu-search', 'baidu-news'],
  capabilities: ['search'],
  searchConfig: {
    engine: 'baidu',
    supportedActions: ['search', 'news'],
    defaultLang: 'zh-CN',
    timeoutMs: 30000,
    cacheTtlMs: 300000,
    useBrowserProfile: true,
  },
  credentialFields: [],
}

export default searchBaiduConfig


export interface DiscoverySavedModelSet {
  id: string
  name: string
  models: string[]
}

export interface DiscoverySearchDefaults {
  lang?: string
  region?: string
  safeSearch: 'off' | 'moderate' | 'strict'
  limit: number
}

export interface DiscoveryFetchDefaults {
  mode: 'readable' | 'full'
  format: 'markdown' | 'text' | 'html'
  render: 'auto' | 'http' | 'browser'
}

export interface DiscoveryConfig {
  defaultAiModels: string[]
  savedModelSets: DiscoverySavedModelSet[]
  defaultSearchParams: DiscoverySearchDefaults
  defaultFetchParams: DiscoveryFetchDefaults
}

export const DEFAULT_DISCOVERY_AI_MODELS = [
  'deepseek-v4-pro-search',
  'deepseek-v4-pro-think-search',
  'Qwen3.6-Plus',
  'Auto',
]

export const DEFAULT_DISCOVERY_CONFIG: DiscoveryConfig = {
  defaultAiModels: [...DEFAULT_DISCOVERY_AI_MODELS],
  savedModelSets: [],
  defaultSearchParams: {
    safeSearch: 'moderate',
    limit: 10,
  },
  defaultFetchParams: {
    mode: 'readable',
    format: 'markdown',
    render: 'auto',
  },
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.map(value => value.trim()).filter(Boolean)))
}

function normalizeSavedModelSets(input: DiscoverySavedModelSet[] | undefined): DiscoverySavedModelSet[] {
  if (!Array.isArray(input)) return []
  return input
    .filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
    .map(item => ({
      id: item.id,
      name: item.name,
      models: dedupeStrings(Array.isArray(item.models) ? item.models : []),
    }))
    .filter(item => item.id && item.name)
}

export function normalizeDiscoveryConfig(config?: Partial<DiscoveryConfig>): DiscoveryConfig {
  const defaultAiModels = dedupeStrings(
    Array.isArray(config?.defaultAiModels) && config.defaultAiModels.length > 0
      ? config.defaultAiModels
      : DEFAULT_DISCOVERY_CONFIG.defaultAiModels,
  )

  return {
    defaultAiModels,
    savedModelSets: normalizeSavedModelSets(config?.savedModelSets),
    defaultSearchParams: {
      ...DEFAULT_DISCOVERY_CONFIG.defaultSearchParams,
      ...(config?.defaultSearchParams || {}),
      limit: Math.min(
        Math.max(Number(config?.defaultSearchParams?.limit ?? DEFAULT_DISCOVERY_CONFIG.defaultSearchParams.limit), 1),
        100,
      ),
    },
    defaultFetchParams: {
      ...DEFAULT_DISCOVERY_CONFIG.defaultFetchParams,
      ...(config?.defaultFetchParams || {}),
    },
  }
}

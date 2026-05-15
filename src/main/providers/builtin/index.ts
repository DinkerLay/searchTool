import deepseekConfig from './deepseek'
import glmConfig from './glm'
import kimiConfig from './kimi'
import minimaxConfig from './minimax'
import mimoConfig from './mimo'
import perplexityConfig from './perplexity'
import qwenConfig from './qwen'
import qwenAiConfig from './qwen-ai'
import zaiConfig from './zai'
import searchBingConfig from './search-bing'
import searchBaiduConfig from './search-baidu'
import searchDuckDuckGoConfig from './search-duckduckgo'
import searchGoogleConfig from './search-google'
import searchYandexConfig from './search-yandex'
import searchEcosiaConfig from './search-ecosia'
import type { BuiltinProviderConfig } from '../../store/types'

export const builtinProviders: BuiltinProviderConfig[] = [
  deepseekConfig,
  glmConfig,
  kimiConfig,
  minimaxConfig,
  mimoConfig,
  perplexityConfig,
  qwenConfig,
  qwenAiConfig,
  zaiConfig,
  searchBingConfig,
  searchBaiduConfig,
  searchDuckDuckGoConfig,
  searchGoogleConfig,
  searchYandexConfig,
  searchEcosiaConfig,
]

export const builtinProviderMap: Record<string, BuiltinProviderConfig> = {
  deepseek: deepseekConfig,
  glm: glmConfig,
  kimi: kimiConfig,
  minimax: minimaxConfig,
  mimo: mimoConfig,
  perplexity: perplexityConfig,
  qwen: qwenConfig,
  'qwen-ai': qwenAiConfig,
  zai: zaiConfig,
  'search-bing': searchBingConfig,
  'search-baidu': searchBaiduConfig,
  'search-duckduckgo': searchDuckDuckGoConfig,
  'search-google': searchGoogleConfig,
  'search-yandex': searchYandexConfig,
  'search-ecosia': searchEcosiaConfig,
}

export function getBuiltinProvider(id: string): BuiltinProviderConfig | undefined {
  return builtinProviderMap[id]
}

export function getBuiltinProviders(): BuiltinProviderConfig[] {
  return builtinProviders
}

export {
  deepseekConfig,
  glmConfig,
  kimiConfig,
  minimaxConfig,
  mimoConfig,
  perplexityConfig,
  qwenConfig,
  qwenAiConfig,
  zaiConfig,
  searchBingConfig,
  searchBaiduConfig,
  searchDuckDuckGoConfig,
  searchGoogleConfig,
  searchYandexConfig,
  searchEcosiaConfig,
}

export default builtinProviders

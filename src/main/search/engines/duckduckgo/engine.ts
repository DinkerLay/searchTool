import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class DuckDuckGoSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'duckduckgo'
  name = 'DuckDuckGo'
  supportedActions: SearchAction[] = ['search', 'news']

  buildUrl(action: SearchAction, query: SearchQuery): string {
    const url = new URL(action === 'news' ? 'https://duckduckgo.com/' : 'https://html.duckduckgo.com/html/')
    url.searchParams.set('q', this.buildQuery(query))
    if (action === 'news') {
      url.searchParams.set('iar', 'news')
      url.searchParams.set('ia', 'news')
    } else {
      url.searchParams.set('t', 'h')
      url.searchParams.set('ia', 'web')
    }
    if (query.lang || query.region) {
      url.searchParams.set('kl', this.toDuckDuckGoRegion(query.lang, query.region))
    } else if (action === 'news') {
      url.searchParams.set('kl', 'us-en')
    }
    return url.toString()
  }

  private buildQuery(query: SearchQuery): string {
    const parts = [query.text]
    if (query.site) parts.push(`site:${query.site}`)
    if (query.file) parts.push(`filetype:${query.file}`)
    return parts.join(' ')
  }

  private toDuckDuckGoRegion(lang?: string, region?: string): string {
    const lower = (lang || '').toLowerCase()
    const map: Record<string, string> = {
      en: 'us-en',
      'en-us': 'us-en',
      'en-gb': 'uk-en',
      zh: 'cn-zh',
      'zh-cn': 'cn-zh',
      'zh-tw': 'tw-zh',
      ja: 'jp-ja',
      ko: 'kr-ko',
    }
    if (region) {
      const country = region.toLowerCase()
      const language = lower.split('-')[0] || (country === 'cn' ? 'zh' : 'en')
      return `${country}-${language}`
    }
    return map[lower] || lower
  }
}

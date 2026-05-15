import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class BingSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'bing'
  name = 'Bing'

  buildUrl(action: SearchAction, query: SearchQuery): string {
    const url = new URL(action === 'news' ? 'https://www.bing.com/news/search' : 'https://www.bing.com/search')
    url.searchParams.set('q', this.buildQuery(query))
    url.searchParams.set('count', String(query.limit))
    if (query.start > 0) {
      url.searchParams.set('first', String(query.start + 1))
    }
    if (query.lang) {
      url.searchParams.set('setlang', query.lang.toLowerCase())
    }
    if (query.region) {
      url.searchParams.set('cc', query.region.toLowerCase())
      url.searchParams.set('mkt', this.toMarket(query.lang, query.region))
    }
    return url.toString()
  }

  private buildQuery(query: SearchQuery): string {
    const parts = [query.text]
    if (query.site) parts.push(`site:${query.site}`)
    if (query.file) parts.push(`filetype:${query.file}`)
    return parts.join(' ')
  }

  private toMarket(lang?: string, region?: string): string {
    const language = (lang || 'en-US').split('-')[0].toLowerCase()
    const country = (region || 'us').toUpperCase()
    return `${language}-${country}`
  }
}

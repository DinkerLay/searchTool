import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class DuckDuckGoSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'duckduckgo'
  name = 'DuckDuckGo'
  supportedActions: SearchAction[] = ['search']

  buildUrl(action: SearchAction, query: SearchQuery): string {
    const url = new URL('https://duckduckgo.com/')
    url.searchParams.set('q', this.buildQuery(query))
    if (action === 'news') {
      url.searchParams.set('iar', 'news')
      url.searchParams.set('ia', 'news')
    }
    if (query.lang) {
      url.searchParams.set('kl', query.lang.toLowerCase())
    }
    return url.toString()
  }

  private buildQuery(query: SearchQuery): string {
    const parts = [query.text]
    if (query.site) parts.push(`site:${query.site}`)
    if (query.file) parts.push(`filetype:${query.file}`)
    return parts.join(' ')
  }
}

import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class GoogleSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'google'
  name = 'Google'

  buildUrl(action: SearchAction, query: SearchQuery): string {
    const url = new URL('https://www.google.com/search')
    url.searchParams.set('q', this.buildQuery(query))
    url.searchParams.set('num', String(Math.min(query.limit, 100)))
    url.searchParams.set('nfpr', '1')
    if (query.start > 0) {
      url.searchParams.set('start', String(query.start))
    }
    if (action === 'news') {
      url.searchParams.set('tbm', 'nws')
    }
    if (query.lang) {
      url.searchParams.set('hl', query.lang.toLowerCase())
    }
    if (query.region) {
      url.searchParams.set('gl', query.region.toLowerCase())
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

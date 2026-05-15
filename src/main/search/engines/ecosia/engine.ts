import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class EcosiaSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'ecosia'
  name = 'Ecosia'
  supportedActions: SearchAction[] = ['search']

  buildUrl(_action: SearchAction, query: SearchQuery): string {
    const url = new URL('https://www.ecosia.org/search')
    url.searchParams.set('method', 'index')
    url.searchParams.set('q', this.buildQuery(query))
    if (query.start > 0) {
      url.searchParams.set('p', String(Math.floor(query.start / Math.max(query.limit, 1))))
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

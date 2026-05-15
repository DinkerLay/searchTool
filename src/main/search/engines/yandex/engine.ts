import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class YandexSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'yandex'
  name = 'Yandex'
  supportedActions: SearchAction[] = ['search']

  buildUrl(_action: SearchAction, query: SearchQuery): string {
    const url = new URL('https://www.yandex.com/search/')
    url.searchParams.set('text', this.buildQuery(query))
    url.searchParams.set('p', String(Math.floor(query.start / Math.max(query.limit, 1))))
    return url.toString()
  }

  private buildQuery(query: SearchQuery): string {
    const parts = [query.text]
    if (query.site) parts.push(`site:${query.site}`)
    if (query.file) parts.push(`mime:${query.file}`)
    if (query.lang) parts.push(`lang:${query.lang.split('-')[0].toLowerCase()}`)
    return parts.join(' ')
  }
}

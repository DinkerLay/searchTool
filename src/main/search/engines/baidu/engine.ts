import { BaseBrowserSearchEngine } from '../BaseBrowserSearchEngine'
import { SearchAction, SearchEngineId, SearchQuery } from '../../core/types'

export class BaiduSearchEngine extends BaseBrowserSearchEngine {
  id: SearchEngineId = 'baidu'
  name = 'Baidu'

  buildUrl(action: SearchAction, query: SearchQuery): string {
    const url = new URL(action === 'news' ? 'https://www.baidu.com/s' : 'https://www.baidu.com/s')
    url.searchParams.set('wd', this.buildQuery(query))
    url.searchParams.set('rn', String(query.limit))
    if (query.start > 0) {
      url.searchParams.set('pn', String(query.start))
    }
    if (action === 'news') {
      url.searchParams.set('tn', 'news')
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


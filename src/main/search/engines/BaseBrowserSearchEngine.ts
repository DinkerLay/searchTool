import { browserRunner } from '../browser/BrowserRunner'
import { normalizeResult } from '../core/normalize'
import { SearchAction, SearchEngineId, SearchQuery, SearchResult } from '../core/types'
import { SearchError, SearchErrorReason } from '../core/errors'
import { SearchEngine } from './SearchEngine'
import { createGenericExtractorScript } from './sharedExtractor'

export abstract class BaseBrowserSearchEngine implements SearchEngine {
  abstract id: SearchEngineId
  abstract name: string
  supportedActions: SearchAction[] = ['search', 'news']

  isInitialized(): boolean {
    return true
  }

  abstract buildUrl(action: SearchAction, query: SearchQuery): string

  resultSelector(action: SearchAction): string {
    switch (this.id) {
      case 'bing':
        return action === 'news' ? '.news-card, .newsitem, .b_algo' : '.b_algo'
      case 'baidu':
        return '.result, .c-container'
      case 'duckduckgo':
        return action === 'news'
          ? 'section[data-testid="no-results-message"] ol > li, article[data-testid="result"], div[data-testid="result"]'
          : '.result, [data-testid="result"]'
      case 'google':
        return action === 'news' ? 'div.SoaBEf, g-card, div.MjjYud, div.Gx5Zad' : 'div.g, div.MjjYud, div.Gx5Zad'
      case 'yandex':
        return 'li[data-fast], li.serp-item'
      case 'ecosia':
        return "[data-test-id='mainline-result-web'], [data-test-id='mainline-result-ad']"
    }
  }

  captchaSelector(): string | undefined {
    switch (this.id) {
      case 'google':
        return 'form#captcha-form, #recaptcha, iframe[src*="recaptcha"]'
      case 'baidu':
        return '#wappass, .vcode, input[name="verifycode"]'
      case 'yandex':
        return 'div.CheckboxCaptcha'
      default:
        return undefined
    }
  }

  async search(query: SearchQuery, requestId: string): Promise<SearchResult[]> {
    return this.run('search', query, requestId)
  }

  async news(query: SearchQuery, requestId: string): Promise<SearchResult[]> {
    return this.run('news', query, requestId)
  }

  async image(_query: SearchQuery, _requestId: string): Promise<SearchResult[]> {
    throw new SearchError(SearchErrorReason.UnsupportedAction, `${this.name} image search is not implemented yet`, 400)
  }

  protected async run(action: SearchAction, query: SearchQuery, requestId: string): Promise<SearchResult[]> {
    if (!this.supportedActions.includes(action)) {
      throw new SearchError(SearchErrorReason.UnsupportedAction, `${this.name} does not support ${action}`, 400)
    }

    const timeoutMs = process.env.SEARCH_BROWSER_TIMEOUT_MS
      ? Number(process.env.SEARCH_BROWSER_TIMEOUT_MS)
      : query.timeoutMs
        ? query.timeoutMs
      : query.limit > 20 ? 45000 : 30000

    const runResult = await browserRunner.run({
      engine: this.id,
      action,
      url: this.buildUrl(action, query),
      extractorScript: createGenericExtractorScript(this.id, action),
      resultSelector: this.resultSelector(action),
      captchaSelector: this.captchaSelector(),
      options: {
        timeoutMs,
        requestId,
        proxyMode: query.proxyMode,
      },
    })

    if (!runResult.ok) {
      const code = runResult.error?.code
      if (code === 'captcha') {
        throw new SearchError(SearchErrorReason.Captcha, runResult.error?.message || 'captcha detected', 503)
      }
      if (code === 'timeout') {
        throw new SearchError(SearchErrorReason.Timeout, runResult.error?.message || 'search timeout', 503)
      }
      throw new SearchError(SearchErrorReason.EngineUnavailable, runResult.error?.message || 'search failed', 503)
    }

    const rawResults = Array.isArray(runResult.results) ? runResult.results : []
    const results = rawResults
      .map((item: any, index) => normalizeResult({
        engine: this.id,
        rank: query.start + index + 1,
        type: action === 'news' ? 'news' : 'organic',
        title: item.title,
        url: item.url,
        snippet: item.snippet,
        published_at: item.published_at,
        source: item.source,
      }))
      .filter((result): result is SearchResult => Boolean(result))
      .slice(0, query.limit)

    return results
  }
}

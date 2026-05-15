import { SearchEngineId, SEARCH_ENGINES } from '../core/types'
import { SearchEngine } from './SearchEngine'
import { BingSearchEngine } from './bing/engine'
import { BaiduSearchEngine } from './baidu/engine'
import { DuckDuckGoSearchEngine } from './duckduckgo/engine'
import { GoogleSearchEngine } from './google/engine'
import { YandexSearchEngine } from './yandex/engine'
import { EcosiaSearchEngine } from './ecosia/engine'

class SearchEngineRegistry {
  private engines = new Map<SearchEngineId, SearchEngine>()

  constructor() {
    this.register(new BingSearchEngine())
    this.register(new BaiduSearchEngine())
    this.register(new DuckDuckGoSearchEngine())
    this.register(new GoogleSearchEngine())
    this.register(new YandexSearchEngine())
    this.register(new EcosiaSearchEngine())
  }

  register(engine: SearchEngine): void {
    this.engines.set(engine.id, engine)
  }

  get(id: SearchEngineId): SearchEngine | undefined {
    return this.engines.get(id)
  }

  list(): SearchEngine[] {
    return SEARCH_ENGINES.map(id => this.engines.get(id)).filter((engine): engine is SearchEngine => Boolean(engine))
  }

  ids(): SearchEngineId[] {
    return this.list().map(engine => engine.id)
  }
}

export const searchEngineRegistry = new SearchEngineRegistry()

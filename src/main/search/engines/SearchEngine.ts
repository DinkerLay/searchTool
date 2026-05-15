import { SearchAction, SearchEngineId, SearchQuery, SearchResult } from '../core/types'

export interface SearchEngine {
  id: SearchEngineId
  name: string
  supportedActions: SearchAction[]
  isInitialized(): boolean
  search(query: SearchQuery, requestId: string): Promise<SearchResult[]>
  news(query: SearchQuery, requestId: string): Promise<SearchResult[]>
  image?(query: SearchQuery, requestId: string): Promise<SearchResult[]>
}


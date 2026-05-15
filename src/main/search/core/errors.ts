export class SearchError extends Error {
  constructor(
    public readonly reason: string,
    message: string,
    public readonly status: number = 500
  ) {
    super(message)
    this.name = 'SearchError'
  }
}

export const SearchErrorReason = {
  EmptyQuery: 'EMPTY_QUERY',
  UnknownEngine: 'UNKNOWN_ENGINE',
  UnsupportedAction: 'UNSUPPORTED_ACTION',
  NoEngines: 'NO_ENGINES',
  Timeout: 'TIMEOUT',
  Captcha: 'CAPTCHA',
  NoResults: 'NO_RESULTS',
  NavigationError: 'NAVIGATION_ERROR',
  ExtractError: 'EXTRACT_ERROR',
  EngineUnavailable: 'ENGINE_UNAVAILABLE',
} as const

export function toSearchError(error: unknown): SearchError {
  if (error instanceof SearchError) {
    return error
  }
  const message = error instanceof Error ? error.message : String(error)
  return new SearchError(SearchErrorReason.EngineUnavailable, message, 503)
}


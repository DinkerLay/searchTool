import { buildClusters } from '../core/clusters'
import { dedupeResults } from '../core/normalize'
import { EngineErrorDetail, SearchAction, SearchEngineId, SearchQuery, SearchResult } from '../core/types'
import { SearchError, SearchErrorReason, toSearchError } from '../core/errors'
import { SearchEngine } from '../engines/SearchEngine'

export interface EngineRunResult {
  engine: SearchEngineId
  ok: boolean
  results: SearchResult[]
  error?: EngineErrorDetail
}

export interface MegaSearchResult {
  results: SearchResult[]
  responded: SearchEngineId[]
  errors: EngineErrorDetail[]
  clusters?: ReturnType<typeof buildClusters>
}

export async function runEngine(engine: SearchEngine, action: SearchAction, query: SearchQuery, requestId: string): Promise<EngineRunResult> {
  try {
    let results: SearchResult[]
    if (action === 'news') {
      results = await engine.news(query, requestId)
    } else if (action === 'image') {
      if (!engine.image) {
        throw new SearchError(SearchErrorReason.UnsupportedAction, `${engine.name} does not support image`, 400)
      }
      results = await engine.image(query, requestId)
    } else {
      results = await engine.search(query, requestId)
    }
    return { engine: engine.id, ok: true, results }
  } catch (error) {
    const searchError = toSearchError(error)
    return {
      engine: engine.id,
      ok: false,
      results: [],
      error: {
        engine: engine.id,
        error: searchError.reason.toLowerCase(),
        message: searchError.message,
      },
    }
  }
}

export async function runMegaSearch(args: {
  engines: SearchEngine[]
  action: SearchAction
  query: SearchQuery
  requestId: string
  timeoutMs?: number
}): Promise<MegaSearchResult> {
  const mode = args.query.mode || 'balanced'
  if (mode === 'any') {
    return runAny(args)
  }
  if (mode === 'fast') {
    return runFast(args)
  }
  return runBalanced(args)
}

async function runBalanced(args: {
  engines: SearchEngine[]
  action: SearchAction
  query: SearchQuery
  requestId: string
  timeoutMs?: number
}): Promise<MegaSearchResult> {
  const timeoutMs = args.timeoutMs || 90000
  const timeout = new Promise<EngineRunResult[]>(resolve => {
    setTimeout(() => resolve([]), timeoutMs)
  })
  const all = Promise.all(args.engines.map(engine => runEngine(engine, args.action, args.query, args.requestId)))
  const runs = await Promise.race([all, timeout])
  return mergeRuns(runs, args)
}

async function runAny(args: {
  engines: SearchEngine[]
  action: SearchAction
  query: SearchQuery
  requestId: string
}): Promise<MegaSearchResult> {
  const runs: EngineRunResult[] = []
  for (const engine of args.engines) {
    const run = await runEngine(engine, args.action, args.query, args.requestId)
    runs.push(run)
    if (run.ok && run.results.length > 0) {
      break
    }
  }
  return mergeRuns(runs, args)
}

async function runFast(args: {
  engines: SearchEngine[]
  action: SearchAction
  query: SearchQuery
  requestId: string
}): Promise<MegaSearchResult> {
  const runs = await Promise.all(args.engines.map(engine => runEngine(engine, args.action, args.query, args.requestId)))
  const firstSuccess = runs.find(run => run.ok && run.results.length > 0)
  if (firstSuccess) {
    return mergeRuns([firstSuccess, ...runs.filter(run => !run.ok)], args)
  }
  return mergeRuns(runs, args)
}

function mergeRuns(
  runs: EngineRunResult[],
  args: { query: SearchQuery; engines: SearchEngine[] }
): MegaSearchResult {
  const responded = runs.filter(run => run.ok).map(run => run.engine)
  const errors = runs.map(run => run.error).filter((error): error is EngineErrorDetail => Boolean(error))
  let results = runs.flatMap(run => run.results)
  results.sort((a, b) => a.rank - b.rank)
  if (args.query.dedupe !== false) {
    results = dedupeResults(results)
  }
  const clusters = args.query.merge !== false ? buildClusters(results, args.engines.length) : undefined
  return { results, responded, errors, clusters }
}

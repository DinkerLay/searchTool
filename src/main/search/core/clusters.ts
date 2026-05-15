import { createHash } from 'crypto'
import { normalizeUrlForClustering } from './normalize'
import { SearchCluster, SearchResult } from './types'

export function buildClusters(results: SearchResult[], enginesQueried: number): SearchCluster[] {
  const denominator = enginesQueried > 0 ? enginesQueried : 1
  const byUrl = new Map<string, {
    canonicalUrl: string
    domain: string
    title: string
    bestRank: number
    scoreSum: number
    occurrences: SearchCluster['occurrences']
  }>()

  for (const result of results) {
    const normalized = normalizeUrlForClustering(result.url)
    if (!normalized) continue
    const rank = result.rank > 0 ? result.rank : 1
    const existing = byUrl.get(normalized)
    if (!existing) {
      byUrl.set(normalized, {
        canonicalUrl: result.url,
        domain: result.domain,
        title: result.title,
        bestRank: rank,
        scoreSum: 1 / rank,
        occurrences: [{ engine: result.engine, rank: result.rank, result_id: result.id }],
      })
      continue
    }

    existing.scoreSum += 1 / rank
    existing.occurrences.push({ engine: result.engine, rank: result.rank, result_id: result.id })
    if (rank < existing.bestRank) {
      existing.bestRank = rank
      existing.title = result.title
      existing.canonicalUrl = result.url
      existing.domain = result.domain
    }
  }

  return [...byUrl.entries()]
    .map(([normalized, value]) => ({
      id: `c_${createHash('md5').update(normalized).digest('hex').slice(0, 16)}`,
      canonical_url: value.canonicalUrl,
      domain: value.domain,
      title: value.title,
      occurrences: value.occurrences,
      engines_count: value.occurrences.length,
      best_rank: value.bestRank,
      score: Math.min(1, Math.round((value.scoreSum / denominator) * 100) / 100),
    }))
    .sort((a, b) => b.score - a.score || a.best_rank - b.best_rank)
}


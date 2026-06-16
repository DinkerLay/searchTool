export function buildDuckDuckGoAnomalyProbeUrl(searchUrl: string): string {
  const search = new URL(searchUrl)
  const query = search.searchParams.get('q') || ''
  const locale = search.searchParams.get('kl') || 'us-en'
  const probe = new URL('https://links.duckduckgo.com/d.js')

  probe.searchParams.set('q', query)
  probe.searchParams.set('l', locale)
  probe.searchParams.set('p', '')

  const ia = search.searchParams.get('ia')
  if (ia) {
    probe.searchParams.set('ia', ia)
  }

  const iar = search.searchParams.get('iar')
  if (iar) {
    probe.searchParams.set('iar', iar)
  }

  return probe.toString()
}

export function isDuckDuckGoAnomalyResponse(body: string): boolean {
  const text = String(body || '').toLowerCase()
  return text.includes('anomalydetectionblock(')
    || text.includes('bots use duckduckgo too')
    || text.includes('human verification')
    || text.includes('unusual traffic')
}

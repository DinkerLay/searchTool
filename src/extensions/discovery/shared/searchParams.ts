export interface DiscoverySearchParamInput {
  text: string
  limit: number
  dedupe: boolean
  merge: boolean
  lang?: string
  region?: string
  date?: string
  site?: string
  file?: string
  timeoutMs?: number
}

export function appendDiscoverySearchParams(
  params: URLSearchParams,
  input: DiscoverySearchParamInput,
): URLSearchParams {
  params.set('text', input.text)
  params.set('limit', String(input.limit))
  params.set('dedupe', String(input.dedupe))
  params.set('merge', String(input.merge))

  if (input.lang) params.set('lang', input.lang)
  if (input.region) params.set('region', input.region)
  if (input.date) params.set('date', input.date)
  if (input.site) params.set('site', input.site)
  if (input.file) params.set('file', input.file)
  if (typeof input.timeoutMs === 'number' && Number.isFinite(input.timeoutMs)) {
    params.set('timeoutMs', String(input.timeoutMs))
  }

  return params
}

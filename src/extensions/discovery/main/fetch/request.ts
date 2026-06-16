export interface DiscoveryFetchRequest {
  url: string
  mode: 'readable' | 'full'
  format: 'markdown' | 'text' | 'html'
  render: 'auto' | 'http' | 'browser'
  proxyMode: 'system' | 'none'
  timeoutMs: number
  maxChars: number
  includeLinks: boolean
  includeImages: boolean
}

const FETCH_MODES = new Set<DiscoveryFetchRequest['mode']>(['readable', 'full'])
const FETCH_FORMATS = new Set<DiscoveryFetchRequest['format']>(['markdown', 'text', 'html'])
const FETCH_RENDERERS = new Set<DiscoveryFetchRequest['render']>(['auto', 'http', 'browser'])
const FETCH_PROXY_MODES = new Set<DiscoveryFetchRequest['proxyMode']>(['system', 'none'])

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(Math.max(Math.trunc(numeric), min), max)
}

export function normalizeDiscoveryFetchRequest(input: unknown): DiscoveryFetchRequest {
  if (!input || typeof input !== 'object') {
    throw new Error('Fetch request body must be an object')
  }

  const raw = input as Record<string, unknown>
  const rawUrl = String(raw.url || '').trim()
  if (!rawUrl) {
    throw new Error('Fetch URL is required')
  }

  let normalizedUrl: string
  try {
    const parsed = new URL(rawUrl)
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('unsupported protocol')
    }
    normalizedUrl = parsed.toString()
  } catch {
    throw new Error('Fetch URL must be a valid http or https URL')
  }

  const mode = FETCH_MODES.has(raw.mode as DiscoveryFetchRequest['mode'])
    ? raw.mode as DiscoveryFetchRequest['mode']
    : 'readable'
  const format = FETCH_FORMATS.has(raw.format as DiscoveryFetchRequest['format'])
    ? raw.format as DiscoveryFetchRequest['format']
    : 'markdown'
  const render = FETCH_RENDERERS.has(raw.render as DiscoveryFetchRequest['render'])
    ? raw.render as DiscoveryFetchRequest['render']
    : 'auto'
  const proxyMode = FETCH_PROXY_MODES.has(raw.proxyMode as DiscoveryFetchRequest['proxyMode'])
    ? raw.proxyMode as DiscoveryFetchRequest['proxyMode']
    : 'system'

  return {
    url: normalizedUrl,
    mode,
    format,
    render,
    proxyMode,
    timeoutMs: clampNumber(raw.timeoutMs, 30000, 1000, 120000),
    maxChars: clampNumber(raw.maxChars, 12000, 1000, 120000),
    includeLinks: raw.includeLinks !== false,
    includeImages: raw.includeImages === true,
  }
}

export function shouldFallbackToBrowser(options: {
  render: DiscoveryFetchRequest['render']
  contentType?: string
  textLength: number
  html?: string
}): boolean {
  if (options.render === 'browser') return true
  if (options.render === 'http') return false

  const contentType = (options.contentType || '').toLowerCase()
  if (contentType && !contentType.includes('html')) {
    return false
  }

  if (options.textLength < 280) {
    return true
  }

  // When the HTTP path already extracted a substantial amount of readable text,
  // prefer that result over forcing a slower browser fallback on app-shell sites.
  if (options.textLength >= 800) {
    return false
  }

  const html = options.html || ''
  return /__NEXT_DATA__|id="__next"|type=["']module["']|data-reactroot|application\/ld\+json/i.test(html)
}

export function isBrowserPageReadyForExtraction(options: {
  readyState?: string
  textLength: number
}): boolean {
  const readyState = (options.readyState || '').toLowerCase()
  if (readyState === 'loading') return false
  return options.textLength >= 120
}

import { normalizeFetchQuality, type FetchQuality } from './contracts.ts'

export interface ExtractionQualityInput {
  title?: string
  text?: string
  markdown?: string
  links?: Array<{ text: string; url: string }>
  publisher?: string
  original_source_url?: string
}

const SHELL_PATTERNS = [
  /continue reading/i,
  /more for you/i,
  /sign in to continue/i,
  /subscribe to continue/i,
]

export function scoreExtractionQuality(input: ExtractionQualityInput): FetchQuality {
  const title = (input.title || '').trim()
  const text = (input.text || '').trim()
  const markdown = (input.markdown || '').trim()
  const combined = `${title}\n${text}\n${markdown}`
  const bodyLength = Math.max(text.length, markdown.length)
  const signals: string[] = []
  let score = 0

  if (bodyLength >= 600) {
    score += 0.45
    signals.push('sufficient-length')
  } else if (bodyLength >= 280) {
    score += 0.25
    signals.push('moderate-length')
  }

  if (title.length >= 10 && title.length <= 160 && !/^(msn|cnn)$/i.test(title)) {
    score += 0.1
    signals.push('heading-found')
  }

  if ((input.links || []).length > 0) {
    score += 0.05
    signals.push('links-found')
  }

  if (/^#\s/m.test(markdown) || /\n\n/.test(markdown)) {
    score += 0.1
    signals.push('structured-content')
  }

  if (input.publisher) {
    score += 0.1
    signals.push('publisher-found')
  }

  if (input.original_source_url) {
    score += 0.2
    signals.push('original-source-found')
  }

  if (bodyLength < 120) {
    score -= 0.15
    signals.push('thin-content')
  }

  if (SHELL_PATTERNS.some((pattern) => pattern.test(combined))) {
    if (bodyLength >= 600 && (input.publisher || input.original_source_url)) {
      score -= 0.2
    } else if (bodyLength >= 600) {
      score -= 0.3
    } else {
      score -= 0.4
    }
    signals.push('shell-like')
  }

  return normalizeFetchQuality({ score, signals })
}

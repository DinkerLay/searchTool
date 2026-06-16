export interface BrowserPageSnapshot {
  readyState: string
  href: string
  title: string
  contentType: string
  text: string
  textLength: number
  html: string
}

export function createBrowserExtractionSnapshot(
  documentRef: Document = globalThis.document,
  options: { includeHtml?: boolean } = {},
): BrowserPageSnapshot {
  const includeHtml = options.includeHtml !== false
  const ELEMENT_NODE = 1
  const TEXT_NODE = 3
  const COMMENT_NODE = 8
  const DOCUMENT_FRAGMENT_NODE = 11
  const VOID_TAGS = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ])
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template'])

  function escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function normalizeWhitespace(value: string): string {
    return value
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim()
  }

  function serializeAttributes(node: Element): string {
    return Array.from(node.attributes || [])
      .map((attr) => ` ${attr.name}="${escapeHtml(attr.value)}"`)
      .join('')
  }

  function serializeChildren(root: ParentNode | ShadowRoot | DocumentFragment): string {
    return Array.from(root.childNodes || [])
      .map((child) => serializeNode(child))
      .join('')
  }

  function serializeNode(node: Node): string {
    if (!node) return ''
    if (node.nodeType === TEXT_NODE) {
      return escapeHtml(node.textContent || '')
    }
    if (node.nodeType === COMMENT_NODE) {
      return ''
    }
    if (node.nodeType === DOCUMENT_FRAGMENT_NODE) {
      return serializeChildren(node as DocumentFragment)
    }
    if (node.nodeType !== ELEMENT_NODE) {
      return ''
    }

    const element = node as Element & { shadowRoot?: ShadowRoot | null }
    const tagName = element.tagName.toLowerCase()
    if (SKIP_TAGS.has(tagName)) {
      return ''
    }

    const attrs = serializeAttributes(element)
    if (VOID_TAGS.has(tagName)) {
      return `<${tagName}${attrs}>`
    }

    let inner = ''
    if (element.shadowRoot) {
      inner += serializeChildren(element.shadowRoot)
    }
    inner += serializeChildren(element)
    return `<${tagName}${attrs}>${inner}</${tagName}>`
  }

  function collectText(root: ParentNode | ShadowRoot | DocumentFragment): string {
    const parts: string[] = []

    function walk(node: Node): void {
      if (!node) return
      if (node.nodeType === TEXT_NODE) {
        const value = node.textContent || ''
        if (value.trim()) {
          parts.push(value)
        }
        return
      }
      if (node.nodeType === COMMENT_NODE) {
        return
      }
      if (node.nodeType === DOCUMENT_FRAGMENT_NODE) {
        Array.from((node as DocumentFragment).childNodes || []).forEach(walk)
        return
      }
      if (node.nodeType !== ELEMENT_NODE) {
        return
      }

      const element = node as Element & { shadowRoot?: ShadowRoot | null }
      const tagName = element.tagName.toLowerCase()
      if (SKIP_TAGS.has(tagName)) {
        return
      }

      if (element.shadowRoot) {
        Array.from(element.shadowRoot.childNodes || []).forEach(walk)
      }
      Array.from(element.childNodes || []).forEach(walk)

      if ([
        'article',
        'aside',
        'blockquote',
        'br',
        'div',
        'figcaption',
        'footer',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'header',
        'li',
        'main',
        'nav',
        'p',
        'section',
        'tr',
      ].includes(tagName)) {
        parts.push('\n')
      }
    }

    Array.from(root.childNodes || []).forEach(walk)
    return normalizeWhitespace(parts.join(' '))
  }

  const documentElement = documentRef.documentElement
  const html = includeHtml && documentElement ? serializeNode(documentElement) : ''
  const text = collectText(documentRef.body || documentRef)

  return {
    readyState: documentRef.readyState || '',
    href: documentRef.URL || documentRef.baseURI || '',
    title: documentRef.title || '',
    contentType: documentRef.contentType || 'text/html',
    text,
    textLength: text.length,
    html,
  }
}

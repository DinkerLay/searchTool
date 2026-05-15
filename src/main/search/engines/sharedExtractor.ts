import { SearchAction, SearchEngineId } from '../core/types'

export function createGenericExtractorScript(engine: SearchEngineId, action: SearchAction): string {
  return `
    (() => {
      const engine = ${JSON.stringify(engine)};
      const action = ${JSON.stringify(action)};
      const clean = (value) => (value || '').replace(/\\s+/g, ' ').trim();
      const absolutize = (href) => {
        try {
          if (!href) return '';
          const url = new URL(href, location.href);
          if (engine === 'google' && url.pathname === '/url' && url.searchParams.get('q')) {
            return url.searchParams.get('q');
          }
          if (engine === 'duckduckgo' && url.searchParams.get('uddg')) {
            return decodeURIComponent(url.searchParams.get('uddg'));
          }
          return url.href;
        } catch {
          return href || '';
        }
      };

      const configs = {
        bing: {
          item: action === 'news' ? '.news-card, .newsitem, .card-with-cluster, .b_algo' : '.b_algo',
          title: 'h2 a, a.title',
          snippet: '.b_caption p, .news_snpt, .snippet, p',
          source: '.source, cite, .b_attribution, .news-source'
        },
        baidu: {
          item: action === 'news' ? '.result, .c-container, [tpl]' : '.result, .c-container',
          title: 'h3 a, .t a, a[data-module="title"], a',
          snippet: '.c-abstract, [data-module="abstract"], .summary-text_560AW, .content-right_8Zs40, .c-span-last, p',
          source: '.c-showurl, .cosc-source-text, .source, cite'
        },
        duckduckgo: {
          item: action === 'news' ? '[data-testid="result"], article, .result' : '[data-testid="result"], .result, article',
          title: 'h2 a, a[data-testid="result-title-a"], a.result__a, a',
          snippet: '[data-result="snippet"], .result__snippet, [data-testid="result-snippet"], span',
          source: '[data-testid="result-extras-url-link"], .result__url, cite'
        },
        google: {
          item: action === 'news' ? 'div.SoaBEf, g-card, div.Gx5Zad, div.MjjYud' : 'div.g, div.MjjYud, div.Gx5Zad',
          title: 'h3, a[role="heading"], div[role="heading"]',
          snippet: '.VwiC3b, .IsZvec, .GI74Re, .aCOpRe, span',
          source: '.NJjxre, cite, .qLRx3b'
        }
      };
      const config = configs[engine];
      const nodes = Array.from(document.querySelectorAll(config.item));
      const results = [];
      const seen = new Set();
      for (const node of nodes) {
        const titleNode = node.querySelector(config.title);
        let linkNode = titleNode && titleNode.closest ? titleNode.closest('a') : null;
        if (!linkNode) linkNode = node.querySelector('a[href]');
        const title = clean(titleNode ? titleNode.innerText || titleNode.textContent : '');
        const href = absolutize(linkNode ? linkNode.getAttribute('href') : '');
        if (!title || !/^https?:\\/\\//i.test(href) || seen.has(href)) continue;
        seen.add(href);
        const snippetNode = node.querySelector(config.snippet);
        const sourceNode = node.querySelector(config.source);
        const timeMatch = clean(node.innerText).match(/(?:\\d{4}[-年/]\\d{1,2}[-月/]\\d{1,2}|\\d+\\s*(?:hours?|days?|minutes?)\\s+ago|\\d+分钟前|\\d+小时前|\\d+天前)/i);
        results.push({
          title,
          url: href,
          snippet: clean(snippetNode ? snippetNode.innerText || snippetNode.textContent : ''),
          source: clean(sourceNode ? sourceNode.innerText || sourceNode.textContent : ''),
          published_at: timeMatch ? timeMatch[0] : undefined,
        });
        if (results.length >= 30) break;
      }
      return results;
    })()
  `
}


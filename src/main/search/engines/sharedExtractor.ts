import { SearchAction, SearchEngineId } from '../core/types'

export function createGenericExtractorScript(engine: SearchEngineId, action: SearchAction): string {
  return `
    (async () => {
      const engine = ${JSON.stringify(engine)};
      const action = ${JSON.stringify(action)};
      const clean = (value) => (value || '').replace(/\\s+/g, ' ').trim();
      const absolutize = (href, baseHref = location.href) => {
        try {
          if (!href) return '';
          const url = new URL(href, baseHref);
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
      const parseDocument = (html) => {
        try {
          return new DOMParser().parseFromString(html, 'text/html');
        } catch {
          return null;
        }
      };
      const isInvalidDuckDuckGoResult = (title, href, node) => {
        if (engine !== 'duckduckgo') return false;
        try {
          const url = new URL(href);
          const text = clean(node.innerText || node.textContent || '').toLowerCase();
          const titleLower = title.toLowerCase();
          const isDuckDuckGoInternal = url.hostname === 'duckduckgo.com' || url.hostname.endsWith('.duckduckgo.com');
          if (isDuckDuckGoInternal) return true;
          if (titleLower.includes('仅包含此网站的结果')) return true;
          if (titleLower.includes('only include results for this site')) return true;
          if (text.includes('举报广告') || text.includes('report ad')) return true;
          return false;
        } catch {
          return true;
        }
      };
      const isInvalidBaiduResult = (title, node) => {
        if (engine !== 'baidu') return false;
        const text = clean(node.innerText || node.textContent || '');
        if (!/[A-Za-z0-9\\u4e00-\\u9fff]/.test(title)) return true;
        if (action === 'news' && title.length < 6 && text.length < 30) return true;
        return false;
      };

      const configs = {
        bing: {
          item: action === 'news' ? '.news-card, .newsitem, .card-with-cluster, .b_algo' : '.b_algo',
          title: 'h2 a, a.title',
          snippet: '.b_caption p, .news_snpt, .snippet, p',
          source: '.source, cite, .b_attribution, .news-source'
        },
        baidu: {
          item: action === 'news' ? '#content_left div.result.c-container, #content_left div.result-op.c-container, div.c-container.new-pmd' : '#content_left div.result.c-container, #content_left div.result-op.c-container, div.c-container.new-pmd',
          title: 'h3 a, .t a, a[data-module="title"]',
          snippet: '.c-abstract, [data-module="abstract"], .summary-text_560AW, .content-right_8Zs40, .c-span-last, p',
          source: '.c-showurl, .cosc-source-text, .source, cite'
        },
        duckduckgo: {
          item: action === 'news'
            ? 'section[data-testid="no-results-message"] ol > li, article[data-testid="result"], div[data-testid="result"]'
            : 'article[data-testid="result"], li[data-layout="organic"], div[data-testid="result"], div.result',
          title: action === 'news'
            ? 'h2, h3, a[data-testid="result-title-a"]'
            : 'a.result__a, a[data-testid="result-title-a"], h2 a, h3 a, h2, .result__title',
          snippet: action === 'news'
            ? 'h2 + div span:last-child, [data-result="snippet"], [data-testid="result-snippet"]'
            : '.result__snippet, .result__body, [data-result="snippet"], [data-testid="result-snippet"]',
          source: action === 'news'
            ? 'img + span, [data-testid="result-source"], [data-testid="result-extras-url-link"], cite'
            : '.result__url, [data-testid="result-extras-url-link"], cite'
        },
        google: {
          item: action === 'news' ? 'div.SoaBEf, g-card, div.Gx5Zad, div.MjjYud' : 'div.g, div.MjjYud, div.Gx5Zad',
          title: 'h3, a[role="heading"], div[role="heading"]',
          snippet: '.VwiC3b, .IsZvec, .GI74Re, .aCOpRe, span',
          source: '.NJjxre, cite, .qLRx3b'
        },
        yandex: {
          item: 'li[data-fast], li.serp-item',
          title: 'h2, a.OrganicTitle-Link',
          snippet: 'span.OrganicTextContentSpan, div.OrganicText, .TextContainer',
          source: 'a.OrganicTitle-Link, cite, .Path'
        },
        ecosia: {
          item: '[data-test-id="mainline-result-web"], [data-test-id="mainline-result-ad"]',
          title: '[data-test-id="result-title"], h2, a',
          snippet: '[data-test-id="result-description"], p',
          source: '[data-test-id="result-link"], cite'
        }
      };
      const config = configs[engine];
      const extractResults = (root, baseHref = location.href) => {
        const nodes = Array.from(root.querySelectorAll(config.item));
        const results = [];
        const seen = new Set();
        for (const node of nodes) {
          const titleNode = node.querySelector(config.title);
          let linkNode = titleNode && titleNode.closest ? titleNode.closest('a') : null;
          if (!linkNode || !linkNode.getAttribute('href')) linkNode = node.querySelector('a[href]');
          const title = clean(titleNode ? titleNode.innerText || titleNode.textContent : '');
          const href = absolutize(linkNode ? linkNode.getAttribute('href') : '', baseHref);
          if (!title || !/^https?:\\/\\//i.test(href) || seen.has(href)) continue;
          if (isInvalidDuckDuckGoResult(title, href, node)) continue;
          if (isInvalidBaiduResult(title, node)) continue;
          seen.add(href);
          const snippetNode = node.querySelector(config.snippet);
          const sourceNode = node.querySelector(config.source);
          const timeMatch = clean(node.innerText || node.textContent || '').match(/(?:\\d{4}[-年/]\\d{1,2}[-月/]\\d{1,2}|\\d+\\s*(?:hours?|days?|minutes?)\\s+ago|\\d+分钟前|\\d+小时前|\\d+天前)/i);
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
      };

      const currentResults = extractResults(document);
      if (currentResults.length > 0 || engine !== 'duckduckgo' || action !== 'search' || typeof fetch !== 'function') {
        return currentResults;
      }

      const fallbackParams = new URLSearchParams(location.search || '');
      if (!fallbackParams.get('q') && location.hash) {
        const hashParams = new URLSearchParams((location.hash || '').replace(/^#/, ''));
        for (const [key, value] of hashParams.entries()) {
          if (!fallbackParams.has(key)) {
            fallbackParams.set(key, value);
          }
        }
      }
      if (!fallbackParams.get('q')) {
        return currentResults;
      }

      const tryDuckDuckGoFetch = async (method) => {
        try {
          const requestInit = method === 'POST'
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                body: fallbackParams.toString(),
                credentials: 'omit',
              }
            : {
                method: 'GET',
                credentials: 'omit',
              };
          const target = method === 'POST'
            ? '/html/'
            : '/html/?' + fallbackParams.toString();
          const response = await fetch(target, requestInit);
          if (!response.ok) return [];
          const html = await response.text();
          const parsed = parseDocument(html);
          if (!parsed) return [];
          return extractResults(parsed, response.url || location.origin + '/html/');
        } catch {
          return [];
        }
      };

      const fetchedResults = await tryDuckDuckGoFetch('POST');
      if (fetchedResults.length > 0) {
        return fetchedResults;
      }
      return await tryDuckDuckGoFetch('GET');
    })()
  `
}

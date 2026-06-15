#!/usr/bin/env node

const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')

const rendererUrl = process.env.SEARCH_PAGE_E2E_RENDERER_URL || 'http://127.0.0.1:5173/#/search'
const query = process.env.SEARCH_PAGE_E2E_QUERY || 'Electron BrowserWindow documentation'
const engine = process.env.SEARCH_PAGE_E2E_ENGINE || 'bing'
const action = process.env.SEARCH_PAGE_E2E_ACTION || 'search'
const mode = process.env.SEARCH_PAGE_E2E_MODE || 'search'
const fetchUrl = process.env.SEARCH_PAGE_E2E_FETCH_URL || 'https://www.electronjs.org/docs/latest/api/browser-window'

async function main() {
  await app.whenReady()

  const win = new BrowserWindow({
    width: 1360,
    height: 920,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
    },
  })

  await win.loadURL(rendererUrl)

  const summary = await win.webContents.executeJavaScript(`
    (async () => {
      const query = ${JSON.stringify(query)};
      const engine = ${JSON.stringify(engine)};
      const action = ${JSON.stringify(action)};
      const mode = ${JSON.stringify(mode)};
      const fetchUrl = ${JSON.stringify(fetchUrl)};
      const actionLabel = action === 'news' ? 'News' : action === 'image' ? 'Image' : 'Web';

      const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
      const textOf = (node) => (node.textContent || '').trim();
      const waitFor = async (predicate, message, timeoutMs = 90000) => {
        const started = Date.now();
        while (Date.now() - started < timeoutMs) {
          const value = predicate();
          if (value) return value;
          await sleep(500);
        }
        throw new Error(message);
      };
      const setValue = (input, value) => {
        const setter = Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value')?.set;
        setter ? setter.call(input, value) : input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const clickByText = async (selector, text, exact = true) => {
        const node = await waitFor(() => Array.from(document.querySelectorAll(selector)).find(item => {
          const current = textOf(item);
          return exact ? current === text : current.includes(text);
        }), 'Missing clickable text: ' + text);
        node.click();
        await sleep(300);
        return node;
      };
      const clickTab = async (text) => {
        const node = await waitFor(() => Array.from(document.querySelectorAll('button.tab-trigger[role="tab"], .tab-trigger[role="tab"]')).find(item => textOf(item) === text), 'Missing tab: ' + text);
        const clickLikeUser = () => {
          node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
          node.click();
        };
        clickLikeUser();
        await sleep(300);
        return node;
      };
      const clickLastByText = async (selector, text) => {
        const node = await waitFor(() => {
          const nodes = Array.from(document.querySelectorAll(selector)).filter(item => textOf(item) === text);
          return nodes[nodes.length - 1];
        }, 'Missing clickable text: ' + text);
        node.click();
        await sleep(300);
        return node;
      };
      const findLastByText = async (selector, text) => {
        return await waitFor(() => {
          const nodes = Array.from(document.querySelectorAll(selector)).filter(item => textOf(item) === text);
          return nodes[nodes.length - 1];
        }, 'Missing clickable text: ' + text);
      };
      const pageSnapshot = () => Array.from(document.querySelectorAll('body *')).map(textOf).filter(Boolean).join('\\n').slice(0, 4000);

      const searchInput = await waitFor(
        () => document.querySelector('input[placeholder="Search query"], input[placeholder="URL to fetch"]'),
        'Discovery input not visible: ' + pageSnapshot()
      );
      setValue(searchInput, mode === 'fetch' ? fetchUrl : query);

      if (mode === 'ai') {
        await clickTab('AI Search');
        await waitFor(() => {
          const text = Array.from(document.querySelectorAll('button, span, div')).map(textOf).join('\\n');
          return text.includes('Refresh models') || text.includes('AI search models') || text.includes('Loading models...');
        }, 'AI Search controls not ready: ' + Array.from(document.querySelectorAll('button, span, div')).map(textOf).join('\\n').slice(0, 1200));
      }

      if (mode === 'fetch') {
        await clickTab('Fetch');
        await clickLastByText('button', 'Fetch');
        await waitFor(() => {
          const error = document.querySelector('.text-destructive')?.textContent;
          if (error) throw new Error('Page Fetch failed: ' + error);
          const text = Array.from(document.querySelectorAll('body *')).map(textOf).join('\\n');
          return text.includes('Method:') && text.includes('Content-Type:') && Boolean(document.querySelector('pre'));
        }, 'No Fetch result rendered: ' + pageSnapshot(), 180000);

        const fetchTitle = Array.from(document.querySelectorAll('div.text-base.font-medium')).map(textOf)
          .find((value) => value && value !== 'Fetch Result' && value !== 'AI Answer' && value !== 'Search') || '';

        return {
          rendererUrl: location.href,
          query: fetchUrl,
          engine,
          action,
          mode,
          resultCount: 1,
          hasAiAnswer: false,
          top: {
            title: fetchTitle,
            url: fetchUrl,
            snippet: pageSnapshot().slice(0, 500),
          },
          browserViewText: '',
        };
      }

      if (mode === 'ai') {
        const submit = await findLastByText('button', 'AI Search');
        if (submit.disabled) {
          throw new Error('AI Search submit is disabled: ' + pageSnapshot());
        }
        submit.click();
        await sleep(300);
      } else {
        const providerSelect = Array.from(document.querySelectorAll('select')).find(select =>
          Array.from(select.options).some(option => option.value === 'single')
        );
        if (!providerSelect) throw new Error('Provider select not found');
        setValue(providerSelect, 'single');

        await clickByText('button', actionLabel);
        await clickByText('button', engine, false);
        await clickLastByText('button', 'Search');
      }

      if (mode === 'ai') {
        await waitFor(() => {
          const text = Array.from(document.querySelectorAll('body *')).map(textOf).join('\\n');
          return text.includes('AI Answer') && text.includes('Model web search');
        }, 'No AI Search answer rendered: ' + pageSnapshot(), 180000);

      } else {
        await waitFor(() => {
          const error = document.querySelector('.text-destructive')?.textContent;
          if (error) throw new Error('Page search failed: ' + error);
          return document.querySelectorAll('a[target="_blank"]').length > 0;
        }, 'No page search results rendered', 90000);

        await waitFor(() => {
          const text = Array.from(document.querySelectorAll('aside *')).map(textOf).join('\\n');
          return text.includes('Status: done') && text.toLowerCase().includes('engine: ' + engine);
        }, 'Browser View did not reach done state for selected provider');
      }

      const cards = Array.from(document.querySelectorAll('a[target="_blank"]')).filter(anchor => anchor.querySelector('h2'));
      const top = cards[0] || null;
      const badges = Array.from(document.querySelectorAll('span')).map(textOf);
      if (mode !== 'ai' && !badges.some(value => value.toLowerCase() === engine)) {
        throw new Error('Selected provider badge not rendered: ' + engine);
      }

      const browserViewText = Array.from(document.querySelectorAll('aside *')).map(textOf).join('\\n');
      if (mode !== 'ai') {
        if (!browserViewText.includes('Browser View')) {
          throw new Error('Browser View panel not rendered');
        }
        if (!browserViewText.includes('Proxy mode')) {
          throw new Error('Browser View proxy mode not rendered');
        }
      }

      return {
        rendererUrl: location.href,
        query,
        engine,
        action,
        mode,
        resultCount: cards.length,
        hasAiAnswer: Array.from(document.querySelectorAll('body *')).map(textOf).join('\\n').includes('AI Answer'),
        top: {
          title: top?.querySelector('h2')?.textContent || '',
          url: top?.href || '',
          snippet: top?.querySelector('p')?.textContent || '',
        },
        browserViewText,
      };
    })()
  `)

  assert.equal(summary.query, mode === 'fetch' ? fetchUrl : query)
  assert.equal(summary.engine, engine)
  assert.equal(summary.action, action)
  assert.equal(summary.mode, mode)
  if (mode === 'ai') {
    assert.equal(summary.hasAiAnswer, true, 'Page AI Search did not render an answer')
  } else {
    assert.ok(summary.resultCount > 0, 'Page rendered no results')
    assert.ok(summary.top.title, 'Page top result missing title')
    assert.ok(summary.top.url, 'Page top result missing URL')
  }

  console.log(`PAGE_E2E_SUMMARY ${JSON.stringify(summary)}`)
  win.close()
  app.quit()
}

main().catch((error) => {
  console.error(error)
  app.quit()
  process.exit(1)
})

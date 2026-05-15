#!/usr/bin/env node

const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')

const rendererUrl = process.env.SEARCH_PAGE_E2E_RENDERER_URL || 'http://127.0.0.1:5173/#/search'
const query = process.env.SEARCH_PAGE_E2E_QUERY || 'Electron BrowserWindow documentation'
const engine = process.env.SEARCH_PAGE_E2E_ENGINE || 'bing'
const action = process.env.SEARCH_PAGE_E2E_ACTION || 'search'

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

      await waitFor(() => document.querySelector('input[placeholder="Search query"]'), 'Search query input not visible');
      const input = document.querySelector('input[placeholder="Search query"]');
      setValue(input, query);

      const providerSelect = Array.from(document.querySelectorAll('select')).find(select =>
        Array.from(select.options).some(option => option.value === 'single')
      );
      if (!providerSelect) throw new Error('Provider select not found');
      setValue(providerSelect, 'single');

      await clickByText('button', actionLabel);
      await clickByText('button', engine, false);
      await clickByText('button', 'Search');

      await waitFor(() => {
        const error = document.querySelector('.text-destructive')?.textContent;
        if (error) throw new Error('Page search failed: ' + error);
        return document.querySelectorAll('a[target="_blank"]').length > 0;
      }, 'No page search results rendered');

      await waitFor(() => {
        const text = Array.from(document.querySelectorAll('aside *')).map(textOf).join('\\n');
        return text.includes('Status: done') && text.toLowerCase().includes('engine: ' + engine);
      }, 'Browser View did not reach done state for selected provider');

      const cards = Array.from(document.querySelectorAll('a[target="_blank"]'));
      const top = cards[0];
      const badges = Array.from(document.querySelectorAll('span')).map(textOf);
      if (!badges.some(value => value.toLowerCase() === engine)) {
        throw new Error('Selected provider badge not rendered: ' + engine);
      }

      const browserViewText = Array.from(document.querySelectorAll('aside *')).map(textOf).join('\\n');
      if (!browserViewText.includes('Browser View')) {
        throw new Error('Browser View panel not rendered');
      }
      if (!browserViewText.includes('Proxy mode')) {
        throw new Error('Browser View proxy mode not rendered');
      }

      return {
        rendererUrl: location.href,
        query,
        engine,
        action,
        resultCount: cards.length,
        top: {
          title: top.querySelector('h2')?.textContent || '',
          url: top.href,
          snippet: top.querySelector('p')?.textContent || '',
        },
        browserViewText,
      };
    })()
  `)

  assert.equal(summary.query, query)
  assert.equal(summary.engine, engine)
  assert.equal(summary.action, action)
  assert.ok(summary.resultCount > 0, 'Page rendered no results')
  assert.ok(summary.top.title, 'Page top result missing title')
  assert.ok(summary.top.url, 'Page top result missing URL')

  console.log(`PAGE_E2E_SUMMARY ${JSON.stringify(summary)}`)
  win.close()
  app.quit()
}

main().catch((error) => {
  console.error(error)
  app.quit()
  process.exit(1)
})

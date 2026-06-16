#!/usr/bin/env node

const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { join } = require('node:path')

const rendererUrl = process.env.SEARCH_PAGE_E2E_RENDERER_URL || 'http://127.0.0.1:5173/#/search'
const query = process.env.SEARCH_PAGE_E2E_QUERY || 'Electron BrowserWindow documentation'
const engine = process.env.SEARCH_PAGE_E2E_ENGINE || 'bing'
const action = process.env.SEARCH_PAGE_E2E_ACTION || 'search'
const mode = process.env.SEARCH_PAGE_E2E_MODE || 'search'
const fetchUrl = process.env.SEARCH_PAGE_E2E_FETCH_URL || 'https://www.electronjs.org/docs/latest/api/browser-window'
const proxyBase = process.env.SEARCH_PAGE_E2E_PROXY_BASE || 'http://127.0.0.1:8080'
const inspectOnly = ['1', 'true', 'yes', 'on'].includes(String(process.env.SEARCH_PAGE_E2E_INSPECT_ONLY || '0').toLowerCase())
const probeFetch = ['1', 'true', 'yes', 'on'].includes(String(process.env.SEARCH_PAGE_E2E_PROBE_FETCH || '0').toLowerCase())
const fetchOptions = {
  mode: process.env.SEARCH_PAGE_E2E_FETCH_MODE || 'readable',
  format: process.env.SEARCH_PAGE_E2E_FETCH_FORMAT || 'markdown',
  render: process.env.SEARCH_PAGE_E2E_FETCH_RENDER || 'auto',
  maxChars: Number(process.env.SEARCH_PAGE_E2E_FETCH_MAX_CHARS || 12000),
  timeoutMs: Number(process.env.SEARCH_PAGE_E2E_FETCH_TIMEOUT_MS || 30000),
  includeLinks: !['0', 'false', 'no', 'off'].includes(String(process.env.SEARCH_PAGE_E2E_FETCH_INCLUDE_LINKS || '1').toLowerCase()),
  includeImages: ['1', 'true', 'yes', 'on'].includes(String(process.env.SEARCH_PAGE_E2E_FETCH_INCLUDE_IMAGES || '0').toLowerCase()),
}
const delegateVerificationWindow = ['1', 'true', 'yes', 'on'].includes(
  String(process.env.SEARCH_PAGE_E2E_DELEGATE_VERIFY_WINDOW || '0').toLowerCase(),
)

async function loadRendererUrl(win, url, attempts = 20) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await win.loadURL(url)
      return
    } catch (error) {
      lastError = error
      if (attempt === attempts) break
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }
  throw lastError
}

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
      preload: join(process.cwd(), 'tests/e2e/search_page_preload.js'),
    },
  })

  await loadRendererUrl(win, rendererUrl)

  if (inspectOnly) {
    const inspection = await win.webContents.executeJavaScript(`
      (() => ({
        href: location.href,
        hasElectronApi: Boolean(window.electronAPI),
        hasAppApi: Boolean(window.electronAPI?.app),
        hasProxyApi: Boolean(window.electronAPI?.proxy),
        hasConfigApi: Boolean(window.electronAPI?.config),
        bodyText: Array.from(document.querySelectorAll('body *'))
          .map(node => (node.textContent || '').trim())
          .filter(Boolean)
          .join('\\n')
          .slice(0, 1500),
      }))()
    `)
    console.log(`PAGE_E2E_INSPECT ${JSON.stringify(inspection)}`)
    win.close()
    app.quit()
    return
  }

  const summary = await win.webContents.executeJavaScript(`
    (async () => {
      const config = ${JSON.stringify({
        query,
        engine,
        action,
        mode,
        fetchUrl,
        proxyBase,
        fetchOptions,
        delegateVerificationWindow,
        probeFetch,
      })};
      const actionLabel = config.action === 'news' ? 'News' : config.action === 'image' ? 'Image' : 'Web';

      const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
      const textOf = (node) => (node?.textContent || '').trim();
      const bodyText = () => Array.from(document.querySelectorAll('body *')).map(textOf).filter(Boolean).join('\\n');
      const pageSnapshot = () => bodyText().slice(0, 5000);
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
        }), 'Missing clickable text: ' + text + '\\n' + pageSnapshot());
        node.click();
        await sleep(300);
        return node;
      };
      const findLastByText = async (selector, text) => {
        return await waitFor(() => {
          const nodes = Array.from(document.querySelectorAll(selector)).filter(item => textOf(item) === text);
          return nodes[nodes.length - 1];
        }, 'Missing clickable text: ' + text + '\\n' + pageSnapshot());
      };
      const clickLastByText = async (selector, text) => {
        const node = await findLastByText(selector, text);
        node.click();
        await sleep(300);
        return node;
      };
      const findActionButton = async (text) => {
        return await waitFor(() => {
          const nodes = Array.from(document.querySelectorAll('button')).filter(item => {
            if (textOf(item) !== text) return false;
            if (item.getAttribute('role') === 'tab') return false;
            return true;
          });
          return nodes[nodes.length - 1];
        }, 'Missing action button: ' + text + '\\n' + pageSnapshot());
      };
      const clickTab = async (text) => {
        const node = await waitFor(() => Array.from(document.querySelectorAll('button.tab-trigger[role="tab"], .tab-trigger[role="tab"]')).find(item => textOf(item) === text), 'Missing tab: ' + text + '\\n' + pageSnapshot());
        node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        node.click();
        await sleep(300);
        return node;
      };
      const findLabeledField = (labelText, selector) => Array.from(document.querySelectorAll('label')).find(label => {
        const current = textOf(label);
        return current.includes(labelText) && label.querySelector(selector);
      });
      const setLabeledSelect = async (labelText, value) => {
        const label = await waitFor(() => findLabeledField(labelText, 'select'), 'Missing select label: ' + labelText + '\\n' + pageSnapshot());
        const select = label.querySelector('select');
        setValue(select, value);
        await sleep(200);
      };
      const setLabeledNumber = async (labelText, value) => {
        const label = await waitFor(() => findLabeledField(labelText, 'input[type="number"]'), 'Missing number input label: ' + labelText + '\\n' + pageSnapshot());
        const input = label.querySelector('input[type="number"]');
        setValue(input, String(value));
        await sleep(200);
      };
      const setLabeledCheckbox = async (labelText, checked) => {
        const label = await waitFor(() => findLabeledField(labelText, 'input[type="checkbox"]'), 'Missing checkbox label: ' + labelText + '\\n' + pageSnapshot());
        const input = label.querySelector('input[type="checkbox"]');
        if (Boolean(input.checked) !== Boolean(checked)) {
          input.click();
          await sleep(200);
        }
      };
      const panelText = (title) => {
        const titleNode = Array.from(document.querySelectorAll('h2, h3, div')).find(node => textOf(node) === title);
        return titleNode ? textOf(titleNode.parentElement || titleNode) : '';
      };
      const installCapture = () => {
        const state = window.__searchE2E = {
          fetchCalls: [],
          browserViewCalls: [],
          verificationCalls: [],
          verificationPatched: false,
        };

        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const resource = args[0];
          const url = typeof resource === 'string'
            ? resource
            : resource instanceof Request
              ? resource.url
              : String(resource?.url || '');
          const response = await originalFetch(...args);

          if (/\\/v1\\/ext\\/fetch(?:\\?|$)/.test(url) || /\\/v1\\/search\\/browser-view\\/status/.test(url)) {
            const clone = response.clone();
            const text = await clone.text();
            let body = null;
            if (text) {
              try {
                body = JSON.parse(text);
              } catch {
                body = { raw: text };
              }
            }

            const entry = {
              url,
              status: response.status,
              ok: response.ok,
              body,
              timestamp: Date.now(),
            };

            if (/\\/v1\\/ext\\/fetch(?:\\?|$)/.test(url)) {
              state.fetchCalls.push(entry);
            } else {
              const parsed = new URL(url, location.href);
              state.browserViewCalls.push({
                ...entry,
                source: parsed.searchParams.get('source') || 'search',
              });
            }
          }

          return response;
        };

        const appApi = window.electronAPI?.app;
        if (appApi && typeof appApi.openVerificationWindow === 'function') {
          const originalOpenVerificationWindow = appApi.openVerificationWindow.bind(appApi);
          try {
            appApi.openVerificationWindow = async (payload) => {
              state.verificationCalls.push({
                payload,
                timestamp: Date.now(),
              });
              if (config.delegateVerificationWindow) {
                return await originalOpenVerificationWindow(payload);
              }
              return { ok: true, intercepted: true };
            };
            state.verificationPatched = true;
          } catch {
            state.verificationPatched = false;
          }
        }

        return state;
      };
      const capture = installCapture();
      const latestFetchCall = () => capture.fetchCalls[capture.fetchCalls.length - 1] || null;
      const latestBrowserView = (source) => {
        const calls = capture.browserViewCalls.filter(entry => entry.source === source);
        const latest = calls[calls.length - 1];
        return latest?.body || null;
      };
      const collectFetchVisibility = () => {
        const text = bodyText();
        return {
          hasMethod: text.includes('Method:'),
          hasContentType: text.includes('Content-Type:'),
          hasOriginalSource: text.includes('Original source'),
          hasActionsTaken: text.includes('Actions taken'),
          hasQuality: text.includes('Quality'),
          hasPreview: Boolean(document.querySelector('pre')),
          hasOpenVerificationWindow: text.includes('Open Verification Window'),
          hasCaptchaBanner: text.includes('Human verification required'),
        };
      };

      const initialInput = await waitFor(
        () => document.querySelector('input[placeholder="Search query"], input[placeholder="URL to fetch"]'),
        'Discovery input not visible: ' + pageSnapshot(),
      );
      setValue(initialInput, config.mode === 'fetch' ? config.fetchUrl : config.query);

      if (config.mode === 'ai') {
        await clickTab('AI Search');
        const aiInput = await waitFor(
          () => document.querySelector('input[placeholder="Search query"]'),
          'AI Search input not visible: ' + pageSnapshot(),
        );
        setValue(aiInput, config.query);
        await waitFor(() => {
          const text = bodyText();
          return text.includes('Refresh models') || text.includes('AI search models') || text.includes('Loading models...');
        }, 'AI Search controls not ready: ' + pageSnapshot());
      }

      if (config.mode === 'fetch') {
        await clickTab('Fetch');
        const fetchInput = await waitFor(
          () => document.querySelector('input[placeholder="URL to fetch"]'),
          'Fetch input not visible: ' + pageSnapshot(),
        );
        setValue(fetchInput, config.fetchUrl);
        await setLabeledSelect('Mode', config.fetchOptions.mode);
        await setLabeledSelect('Format', config.fetchOptions.format);
        await setLabeledSelect('Render', config.fetchOptions.render);
        await setLabeledNumber('Max chars', config.fetchOptions.maxChars);
        await setLabeledNumber('Timeout (ms)', config.fetchOptions.timeoutMs);
        await setLabeledCheckbox('Include links', config.fetchOptions.includeLinks);
        await setLabeledCheckbox('Include images', config.fetchOptions.includeImages);

        const submit = await findActionButton('Fetch');
        if (submit.disabled) {
          throw new Error('Fetch submit is disabled: ' + pageSnapshot());
        }
        submit.click();
        await sleep(300);

        if (config.probeFetch) {
          await sleep(1500);
          const fetchInputState = document.querySelector('input[placeholder="URL to fetch"]');
          return {
            rendererUrl: location.href,
            query: config.fetchUrl,
            mode: config.mode,
            probe: true,
            fetchInputValue: fetchInputState && 'value' in fetchInputState ? fetchInputState.value : '',
            submitDisabled: Boolean(submit.disabled),
            fetchCalls: capture.fetchCalls,
            browserViewCalls: capture.browserViewCalls,
            visible: collectFetchVisibility(),
            bodyText: bodyText().slice(0, 2000),
          };
        }

        const fetchState = await waitFor(() => {
          const fetchCall = latestFetchCall();
          const fetchBody = fetchCall?.body || {};
          const visibility = collectFetchVisibility();
          const fetchBrowserViewText = panelText('Fetch Browser View');
          const fetchBrowserViewSnapshot = latestBrowserView('fetch');
          if (!fetchBrowserViewText.includes('Proxy mode')) {
            throw new Error('Fetch Browser View panel is missing required fields: ' + pageSnapshot());
          }
          if (fetchCall && !fetchCall.ok && fetchBody.reason !== 'captcha_required') {
            throw new Error('Page Fetch failed: ' + JSON.stringify(fetchBody));
          }

          if (fetchBody.reason === 'captcha_required') {
            const browserViewReady = fetchBrowserViewSnapshot?.engine === 'fetch'
              && fetchBrowserViewSnapshot?.action === 'read'
              && fetchBrowserViewSnapshot?.status === 'captcha';
            return browserViewReady && (visibility.hasCaptchaBanner || visibility.hasOpenVerificationWindow)
              ? 'captcha'
              : '';
          }

          if (fetchCall?.ok && (fetchBody.final_url || fetchBody.title || visibility.hasPreview)) {
            const browserViewReady = fetchBrowserViewSnapshot?.engine === 'fetch'
              && fetchBrowserViewSnapshot?.action === 'read'
              && fetchBrowserViewSnapshot?.status === 'done';
            return browserViewReady && visibility.hasPreview ? 'result' : '';
          }

          return '';
        }, 'No Fetch result or captcha state rendered: ' + pageSnapshot(), 180000);

        const fetchCall = latestFetchCall();
        const fetchBody = fetchCall?.body || {};
        const previewText = document.querySelector('pre')?.textContent || '';
        const visibility = collectFetchVisibility();
        const fetchBrowserViewSnapshot = latestBrowserView('fetch');
        const fetchBrowserViewText = panelText('Fetch Browser View');

        if (fetchState === 'captcha') {
          return {
            rendererUrl: location.href,
            query: config.fetchUrl,
            engine: config.engine,
            action: config.action,
            mode: config.mode,
            responseStatus: fetchCall?.status || 0,
            visible: visibility,
            captcha: {
              reason: fetchBody.reason || 'captcha_required',
              message: fetchBody.message || '',
              verifyUrl: fetchBody.verify_url || '',
              verifyPartition: fetchBody.verify_partition || '',
              verifyProxyMode: fetchBody.verify_proxy_mode || '',
              hasOpenVerificationWindow: visibility.hasOpenVerificationWindow,
              verificationCallCount: capture.verificationCalls.length,
              verificationPatched: capture.verificationPatched,
              verificationCalls: capture.verificationCalls,
            },
            browserView: {
              text: fetchBrowserViewText,
              snapshot: fetchBrowserViewSnapshot,
            },
          };
        }

        const titleCandidates = Array.from(document.querySelectorAll('div.text-base.font-medium')).map(textOf);
        const fetchTitle = titleCandidates.find((value) => value && value !== 'Fetch Result' && value !== 'AI Answer' && value !== 'Search') || String(fetchBody.title || '');

        return {
          rendererUrl: location.href,
          query: config.fetchUrl,
          engine: config.engine,
          action: config.action,
          mode: config.mode,
          responseStatus: fetchCall?.status || 0,
          title: fetchTitle,
          finalUrl: fetchBody.final_url || '',
          contentType: fetchBody.content_type || '',
          fetchMethod: fetchBody.fetch_method || '',
          siteName: fetchBody.site_name || '',
          publisher: fetchBody.publisher || '',
          byline: fetchBody.byline || '',
          publishedAt: fetchBody.published_at || '',
          originalSourceUrl: fetchBody.original_source_url || '',
          excerptLength: String(fetchBody.excerpt || '').length,
          previewLength: previewText.length,
          previewSample: previewText.slice(0, 240),
          linksCount: Array.isArray(fetchBody.links) ? fetchBody.links.length : 0,
          actionsTaken: Array.isArray(fetchBody.actions_taken) ? fetchBody.actions_taken : [],
          qualityScore: typeof fetchBody.quality?.score === 'number' ? fetchBody.quality.score : null,
          qualitySignals: Array.isArray(fetchBody.quality?.signals) ? fetchBody.quality.signals : [],
          visible: visibility,
          browserView: {
            text: fetchBrowserViewText,
            snapshot: fetchBrowserViewSnapshot,
          },
        };
      }

      if (config.mode === 'ai') {
        const submit = await findActionButton('AI Search');
        if (submit.disabled) {
          throw new Error('AI Search submit is disabled: ' + pageSnapshot());
        }
        submit.click();
        await sleep(300);
      } else {
        const providerSelect = Array.from(document.querySelectorAll('select')).find(select =>
          Array.from(select.options).some(option => option.value === 'single'),
        );
        if (!providerSelect) throw new Error('Provider select not found');
        setValue(providerSelect, 'single');

        await clickByText('button', actionLabel);
        await clickByText('button', config.engine, false);
        const searchSubmit = await findActionButton('Search');
        if (searchSubmit.disabled) {
          throw new Error('Search submit is disabled: ' + pageSnapshot());
        }
        searchSubmit.click();
        await sleep(300);
      }

      if (config.mode === 'ai') {
        await waitFor(() => {
          const text = bodyText();
          return text.includes('AI Answer') && text.includes('Model web search');
        }, 'No AI Search answer rendered: ' + pageSnapshot(), 180000);
      } else {
        await waitFor(() => {
          const error = document.querySelector('.text-destructive')?.textContent;
          if (error) throw new Error('Page search failed: ' + error);
          return document.querySelectorAll('a[target="_blank"]').length > 0;
        }, 'No page search results rendered: ' + pageSnapshot(), 90000);

        await waitFor(() => {
          const text = panelText('Browser View');
          return text.includes('Status: done') && text.toLowerCase().includes('engine: ' + config.engine);
        }, 'Browser View did not reach done state for selected provider: ' + pageSnapshot());
      }

      const cards = Array.from(document.querySelectorAll('a[target="_blank"]')).filter(anchor => anchor.querySelector('h2'));
      const top = cards[0] || null;
      const badges = Array.from(document.querySelectorAll('span')).map(textOf);
      if (config.mode !== 'ai' && !badges.some(value => value.toLowerCase() === config.engine)) {
        throw new Error('Selected provider badge not rendered: ' + config.engine);
      }

      const browserViewText = panelText('Browser View');
      if (config.mode !== 'ai') {
        if (!browserViewText.includes('Proxy mode')) {
          throw new Error('Browser View proxy mode not rendered: ' + pageSnapshot());
        }
      }

      return {
        rendererUrl: location.href,
        query: config.query,
        engine: config.engine,
        action: config.action,
        mode: config.mode,
        resultCount: cards.length,
        hasAiAnswer: bodyText().includes('AI Answer'),
        top: {
          title: top?.querySelector('h2')?.textContent || '',
          url: top?.href || '',
          snippet: top?.querySelector('p')?.textContent || '',
        },
        browserViewText,
      };
    })()
  `)

  if (summary.probe) {
    console.log(`PAGE_E2E_SUMMARY ${JSON.stringify(summary)}`)
    win.close()
    app.quit()
    return
  }

  assert.equal(summary.engine, engine)
  assert.equal(summary.action, action)
  assert.equal(summary.mode, mode)

  if (mode === 'ai') {
    assert.equal(summary.hasAiAnswer, true, 'Page AI Search did not render an answer')
  } else if (mode === 'fetch') {
    assert.equal(summary.query, fetchUrl)
    if (summary.captcha) {
      assert.equal(summary.captcha.reason, 'captcha_required')
      assert.ok(summary.visible?.hasCaptchaBanner, 'Fetch captcha banner not visible')
    } else {
      assert.equal(summary.responseStatus, 200, 'Fetch result did not return HTTP 200')
      assert.ok(summary.title, 'Page Fetch result missing title')
      assert.ok(summary.finalUrl, 'Page Fetch result missing final URL')
      assert.ok(summary.previewLength > 0, 'Page Fetch result missing preview content')
    }
  } else {
    assert.equal(summary.query, query)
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

const { BrowserWindow } = require('electron')

function csvEnv(name, fallback = '') {
  return String(process.env[name] || fallback)
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

function numberEnv(name, fallback) {
  const value = Number(process.env[name])
  return Number.isFinite(value) ? value : fallback
}

function booleanEnv(name, fallback = false) {
  if (!(name in process.env)) return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(process.env[name]).toLowerCase())
}

function parseProxyBase(rawBase) {
  try {
    const parsed = new URL(rawBase)
    return {
      host: parsed.hostname || '127.0.0.1',
      port: Number(parsed.port || 80) || 80,
    }
  } catch {
    return {
      host: '127.0.0.1',
      port: 8080,
    }
  }
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(condition, timeoutMs, message) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = await condition()
    if (value) {
      return value
    }
    await sleep(250)
  }
  throw new Error(message)
}

async function waitForMainWindow(mainWindow, timeoutMs) {
  await waitFor(
    async () => {
      try {
        return await mainWindow.webContents.executeJavaScript(`
          (() => {
            const ready = document.readyState === 'interactive' || document.readyState === 'complete'
            return !window.location.href.startsWith('chrome-error://')
              && ready
              && Boolean(window.electronAPI?.proxy)
              && Boolean(window.electronAPI?.app)
          })()
        `)
      } catch {
        return false
      }
    },
    timeoutMs,
    'Main window did not expose the Electron preload bridge',
  )
}

async function ensureSearchRoute(mainWindow, timeoutMs) {
  await mainWindow.webContents.executeJavaScript(`
    (() => {
      if (!location.hash.includes('/search')) {
        location.hash = '#/search'
      }
    })()
  `)

  await waitFor(
    async () => {
      try {
        return await mainWindow.webContents.executeJavaScript(`
          (() => location.hash.includes('/search') && document.body?.textContent?.includes('Search'))()
        `)
      } catch {
        return false
      }
    },
    timeoutMs,
    'Search page did not become ready in the Electron main window',
  )
}

async function runScenario(mainWindow, config) {
  return mainWindow.webContents.executeJavaScript(`
    (async () => {
      const config = ${JSON.stringify(config)};
      const actionLabel = config.action === 'news' ? 'News' : config.action === 'image' ? 'Image' : 'Web';
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const textOf = (node) => (node?.textContent || '').trim();
      const bodyText = () => Array.from(document.querySelectorAll('body *')).map(textOf).filter(Boolean).join('\\n');
      const pageSnapshot = () => bodyText().slice(0, 6000);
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
        const node = await waitFor(() => Array.from(document.querySelectorAll(selector)).find((item) => {
          const current = textOf(item);
          return exact ? current === text : current.includes(text);
        }), 'Missing clickable text: ' + text + '\\n' + pageSnapshot());
        node.click();
        await sleep(300);
        return node;
      };
      const findActionButton = async (text) => {
        return waitFor(() => {
          const nodes = Array.from(document.querySelectorAll('button')).filter((item) => {
            if (textOf(item) !== text) return false;
            if (item.getAttribute('role') === 'tab') return false;
            return true;
          });
          return nodes[nodes.length - 1];
        }, 'Missing action button: ' + text + '\\n' + pageSnapshot());
      };
      const clickTab = async (text) => {
        const node = await waitFor(() => Array.from(document.querySelectorAll('button.tab-trigger[role="tab"], .tab-trigger[role="tab"]')).find((item) => textOf(item) === text), 'Missing tab: ' + text + '\\n' + pageSnapshot());
        node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        node.click();
        await sleep(300);
        return node;
      };
      const findLabeledField = (labelText, selector) => Array.from(document.querySelectorAll('label')).find((label) => {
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
        const titleNode = Array.from(document.querySelectorAll('h2, h3, div')).find((node) => textOf(node) === title);
        return titleNode ? textOf(titleNode.parentElement || titleNode) : '';
      };
      const installCapture = () => {
        const state = window.__searchE2E = {
          searchCalls: [],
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

          if (
            /\\/v1\\/ext\\/fetch(?:\\?|$)/.test(url)
            || /\\/v1\\/search\\/browser-view\\/status/.test(url)
            || /\\/v1\\/search\\/(?!browser-view|ai|logs|stats)/.test(url)
          ) {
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
            } else if (/\\/v1\\/search\\/(?!browser-view|ai|logs|stats)/.test(url)) {
              state.searchCalls.push(entry);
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
                return originalOpenVerificationWindow(payload);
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
      const latestSearchCall = () => capture.searchCalls[capture.searchCalls.length - 1] || null;
      const latestFetchCall = () => capture.fetchCalls[capture.fetchCalls.length - 1] || null;
      const latestBrowserView = (source) => {
        const calls = capture.browserViewCalls.filter((entry) => entry.source === source);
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
            engine: config.engine,
            action: config.action,
            mode: config.mode,
            probe: true,
            fetchInputValue: fetchInputState && 'value' in fetchInputState ? fetchInputState.value : '',
            submitDisabled: Boolean(submit.disabled),
            fetchCalls: capture.fetchCalls,
            browserViewCalls: capture.browserViewCalls,
            visible: collectFetchVisibility(),
            bodyText: bodyText().slice(0, 3000),
          };
        }

        const fetchState = await waitFor(() => {
          const fetchCall = latestFetchCall();
          const fetchBody = fetchCall?.body || {};
          const visibility = collectFetchVisibility();
          const fetchBrowserViewText = panelText('Fetch Browser View');
          const fetchBrowserViewSnapshot = latestBrowserView('fetch');
          const error = document.querySelector('.text-destructive')?.textContent;
          if (!fetchBrowserViewText.includes('Proxy mode')) {
            return '';
          }
          if (fetchCall && !fetchCall.ok && fetchBody.reason !== 'captcha_required') {
            throw new Error('Page Fetch failed: ' + JSON.stringify(fetchBody));
          }
          if (error && !fetchCall) {
            throw new Error('Page Fetch failed before structured response: ' + error);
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
        const providerSelect = Array.from(document.querySelectorAll('select')).find((select) =>
          Array.from(select.options).some((option) => option.value === 'single'),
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
        const searchState = await waitFor(() => {
          const error = document.querySelector('.text-destructive')?.textContent;
          const searchCall = latestSearchCall();
          const searchBody = searchCall?.body || {};
          const searchBrowserViewSnapshot = latestBrowserView('search') || {};
          const hasResults = document.querySelectorAll('a[target="_blank"]').length > 0;
          const hasCaptchaBanner = bodyText().includes('Human verification required');
          const hasOpenVerificationWindow = Array.from(document.querySelectorAll('button')).some((item) => textOf(item) === 'Open Verification Window');
          const hasCaptchaState = searchBody.reason === 'captcha_required'
            && hasCaptchaBanner
            && hasOpenVerificationWindow
            && searchBrowserViewSnapshot?.status === 'captcha';

          if (hasCaptchaState) {
            return 'captcha';
          }
          if (error && searchBody.reason !== 'captcha_required' && !hasCaptchaBanner) {
            throw new Error('Page search failed: ' + error);
          }
          if (hasResults) {
            return 'results';
          }
          return null;
        }, 'No page search results or captcha state rendered: ' + pageSnapshot(), 90000);

        if (searchState === 'results') {
          await waitFor(() => {
            const text = panelText('Browser View');
            return text.includes('Status: done') && text.toLowerCase().includes('engine: ' + config.engine);
          }, 'Browser View did not reach done state for selected provider: ' + pageSnapshot());
        } else if (searchState !== 'captcha') {
          throw new Error('Unexpected search state: ' + searchState);
        }
      }

      const cards = Array.from(document.querySelectorAll('a[target="_blank"]')).filter((anchor) => anchor.querySelector('h2'));
      const top = cards[0] || null;
      const searchCallBody = latestSearchCall()?.body || null;
      const isSearchCaptcha = config.mode === 'search' && searchCallBody?.reason === 'captcha_required';
      const badges = Array.from(document.querySelectorAll('span')).map(textOf);
      if (config.mode === 'search' && !isSearchCaptcha && !badges.some((value) => value.toLowerCase() === config.engine)) {
        throw new Error('Selected provider badge not rendered: ' + config.engine);
      }

      const browserViewText = panelText('Browser View');
      if (config.mode !== 'ai' && !browserViewText.includes('Proxy mode')) {
        throw new Error('Browser View proxy mode not rendered: ' + pageSnapshot());
      }

      return {
        searchCall: searchCallBody,
        rendererUrl: location.href,
        query: config.query,
        engine: config.engine,
        action: config.action,
        mode: config.mode,
        resultCount: cards.length,
        hasAiAnswer: bodyText().includes('AI Answer'),
        visible: config.mode === 'search'
          ? {
              hasCaptchaBanner: bodyText().includes('Human verification required'),
              hasOpenVerificationWindow: Array.from(document.querySelectorAll('button')).some((item) => textOf(item) === 'Open Verification Window'),
            }
          : undefined,
        captcha: isSearchCaptcha
          ? {
              reason: searchCallBody.reason || 'captcha_required',
              message: searchCallBody.message || '',
              verifyUrl: searchCallBody.verify_url || '',
              verifyPartition: searchCallBody.verify_partition || '',
              verifyProxyMode: searchCallBody.verify_proxy_mode || 'system',
              verificationPatched: capture.verificationPatched,
              verificationCallCount: capture.verificationCalls.length,
              verificationCalls: capture.verificationCalls,
            }
          : undefined,
        top: {
          title: top?.querySelector('h2')?.textContent || '',
          url: top?.href || '',
          snippet: top?.querySelector('p')?.textContent || '',
        },
        browserView: {
          snapshot: latestBrowserView('search') || null,
          text: browserViewText,
        },
        browserViewText,
      };
    })()
  `, true)
}

async function collectVerificationWindowState(mainWindow, timeoutMs) {
  const childWindow = await waitFor(
    async () => BrowserWindow.getAllWindows().find((window) => window.id !== mainWindow.id && !window.isDestroyed()),
    timeoutMs,
    'Verification window did not open in the Electron app',
  )

  const snapshot = global.__CHAT2API_VERIFICATION_WINDOW_STATE__ || null
  return {
    observed: true,
    id: childWindow.id,
    url: snapshot?.currentUrl || childWindow.webContents.getURL(),
    requestedUrl: snapshot?.requestedUrl || '',
    partition: snapshot?.partition || '',
    proxyMode: snapshot?.proxyMode || '',
    title: snapshot?.title || childWindow.getTitle(),
    readyToShow: Boolean(snapshot?.readyToShow),
    lastError: snapshot?.lastError || '',
    parentMatchesMainWindow: snapshot?.parentMatchesMainWindow ?? (childWindow.getParentWindow()?.id === mainWindow.id),
  }
}

async function closeExtraWindows(mainWindow) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.id === mainWindow.id || window.isDestroyed()) {
      continue
    }
    window.close()
    await sleep(100)
  }
}

async function runSearchPageAppDriver({ mainWindow, storeManager }) {
  const timeoutMs = numberEnv('SEARCH_PAGE_E2E_DRIVER_TIMEOUT_MS', 180000)
  const config = {
    query: process.env.SEARCH_PAGE_E2E_QUERY || 'Electron BrowserWindow documentation',
    engine: process.env.SEARCH_PAGE_E2E_ENGINE || 'bing',
    action: process.env.SEARCH_PAGE_E2E_ACTION || 'search',
    mode: process.env.SEARCH_PAGE_E2E_MODE || 'search',
    fetchUrl: process.env.SEARCH_PAGE_E2E_FETCH_URL || 'https://www.electronjs.org/docs/latest/api/browser-window',
    proxyBase: process.env.SEARCH_PAGE_E2E_PROXY_BASE || 'http://127.0.0.1:8080',
    delegateVerificationWindow: booleanEnv('SEARCH_PAGE_E2E_DELEGATE_VERIFY_WINDOW', true),
    probeFetch: booleanEnv('SEARCH_PAGE_E2E_PROBE_FETCH', false),
    fetchOptions: {
      mode: process.env.SEARCH_PAGE_E2E_FETCH_MODE || 'readable',
      format: process.env.SEARCH_PAGE_E2E_FETCH_FORMAT || 'markdown',
      render: process.env.SEARCH_PAGE_E2E_FETCH_RENDER || 'auto',
      maxChars: numberEnv('SEARCH_PAGE_E2E_FETCH_MAX_CHARS', 12000),
      timeoutMs: numberEnv('SEARCH_PAGE_E2E_FETCH_TIMEOUT_MS', 30000),
      includeLinks: booleanEnv('SEARCH_PAGE_E2E_FETCH_INCLUDE_LINKS', true),
      includeImages: booleanEnv('SEARCH_PAGE_E2E_FETCH_INCLUDE_IMAGES', false),
    },
    aiModels: csvEnv('SEARCH_PAGE_E2E_AI_MODELS', ''),
  }
  const desiredProxy = parseProxyBase(config.proxyBase)
  const originalConfig = storeManager?.getConfig?.()
  const shouldRestoreConfig = Boolean(
    originalConfig
      && (
        originalConfig.proxyHost !== desiredProxy.host
        || Number(originalConfig.proxyPort || 0) !== desiredProxy.port
      ),
  )

  try {
    if (shouldRestoreConfig && storeManager) {
      storeManager.updateConfig({
        proxyHost: desiredProxy.host,
        proxyPort: desiredProxy.port,
      })
    }

    await waitForMainWindow(mainWindow, timeoutMs)

    if (shouldRestoreConfig) {
      mainWindow.webContents.reloadIgnoringCache()
      await waitForMainWindow(mainWindow, timeoutMs)
    }

    await ensureSearchRoute(mainWindow, timeoutMs)

    const summary = await runScenario(mainWindow, config)
    const withWindowState = {
      driverSurface: 'electron-main-window',
      mainWindowUrl: mainWindow.webContents.getURL(),
      ...summary,
    }

    if (withWindowState.captcha && config.delegateVerificationWindow) {
      withWindowState.captcha.realVerificationWindow = await collectVerificationWindowState(mainWindow, timeoutMs)
    }

    console.log(`PAGE_E2E_SUMMARY ${JSON.stringify(withWindowState)}`)
    await sleep(100)
    await closeExtraWindows(mainWindow)
  } finally {
    if (shouldRestoreConfig && storeManager && originalConfig) {
      storeManager.updateConfig({
        proxyHost: originalConfig.proxyHost,
        proxyPort: originalConfig.proxyPort,
      })
    }
  }
}

module.exports = {
  runSearchPageAppDriver,
}

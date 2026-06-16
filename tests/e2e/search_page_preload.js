const { contextBridge } = require('electron')

function parseProxyBase() {
  const raw = process.env.SEARCH_PAGE_E2E_PROXY_BASE || 'http://127.0.0.1:8080'

  try {
    const parsed = new URL(raw)
    return {
      proxyHost: parsed.hostname || '127.0.0.1',
      proxyPort: Number(parsed.port || 80) || 8080,
    }
  } catch {
    return {
      proxyHost: '127.0.0.1',
      proxyPort: 8080,
    }
  }
}

const config = parseProxyBase()

contextBridge.exposeInMainWorld('electronAPI', {
  app: {
    openVerificationWindow: async (payload) => ({ ok: true, intercepted: true, payload }),
  },
  config: {
    get: async () => config,
  },
  proxy: {
    getStatus: async () => ({
      isRunning: true,
      host: config.proxyHost,
      port: config.proxyPort,
    }),
    start: async () => true,
  },
  providers: {
    getAll: async () => [],
  },
})

import { BrowserWindow, session } from 'electron'
import { getMainWindow } from './manager'

export interface VerificationWindowOptions {
  url: string
  partition?: string
  proxyMode?: 'system' | 'none'
  title?: string
}

const VERIFICATION_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
const VERIFICATION_WINDOW_STATE_KEY = '__CHAT2API_VERIFICATION_WINDOW_STATE__'

let verificationWindow: BrowserWindow | null = null

export interface VerificationWindowSnapshot {
  observed: boolean
  requestedUrl: string
  currentUrl: string
  partition: string
  proxyMode: 'system' | 'none'
  title: string
  readyToShow: boolean
  parentMatchesMainWindow: boolean
  windowId?: number
  parentWindowId?: number
  lastError?: string
}

function updateVerificationWindowSnapshot(
  partial: Partial<VerificationWindowSnapshot>,
  seed?: Partial<VerificationWindowSnapshot>,
): VerificationWindowSnapshot {
  const current = ((globalThis as Record<string, unknown>)[VERIFICATION_WINDOW_STATE_KEY] as VerificationWindowSnapshot | undefined)
    || {
      observed: false,
      requestedUrl: '',
      currentUrl: '',
      partition: '',
      proxyMode: 'system',
      title: 'Chat2API Verification',
      readyToShow: false,
      parentMatchesMainWindow: false,
    }

  const next = {
    ...current,
    ...(seed || {}),
    ...partial,
  }
  ;(globalThis as Record<string, unknown>)[VERIFICATION_WINDOW_STATE_KEY] = next
  return next
}

export function getVerificationWindowSnapshot(): VerificationWindowSnapshot | null {
  const snapshot = (globalThis as Record<string, unknown>)[VERIFICATION_WINDOW_STATE_KEY] as VerificationWindowSnapshot | undefined
  return snapshot ? { ...snapshot } : null
}

function readVerificationWindowUrl(win: BrowserWindow | null): string {
  if (!win || win.isDestroyed()) {
    return ''
  }

  try {
    return win.webContents.getURL()
  } catch {
    return ''
  }
}

export async function openVerificationWindow(options: VerificationWindowOptions): Promise<void> {
  const partition = options.partition || `persist:verification-${Date.now()}`
  const proxyMode = options.proxyMode || 'system'
  const verificationSession = session.fromPartition(partition)

  await verificationSession.setProxy({ mode: proxyMode === 'none' ? 'direct' : 'system' })
  await verificationSession.setUserAgent(VERIFICATION_USER_AGENT)

  if (verificationWindow && !verificationWindow.isDestroyed()) {
    verificationWindow.close()
  }

  const parentWindow = getMainWindow() || null
  verificationWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    parent: parentWindow || undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      javascript: true,
      partition,
    },
    autoHideMenuBar: true,
    title: options.title || 'Chat2API Verification',
  })

  updateVerificationWindowSnapshot(
    {
      observed: true,
      requestedUrl: options.url,
      currentUrl: '',
      partition,
      proxyMode,
      title: options.title || 'Chat2API Verification',
      readyToShow: false,
      parentMatchesMainWindow: verificationWindow.getParentWindow()?.id === parentWindow?.id,
      windowId: verificationWindow.id,
      parentWindowId: parentWindow?.id,
      lastError: undefined,
    },
  )

  verificationWindow.webContents.setWindowOpenHandler(({ url }) => {
    updateVerificationWindowSnapshot({
      requestedUrl: url,
    })
    void verificationWindow?.loadURL(url)
    return { action: 'deny' }
  })

  verificationWindow.once('ready-to-show', () => {
    updateVerificationWindowSnapshot({
      readyToShow: true,
      currentUrl: readVerificationWindowUrl(verificationWindow),
    })
    verificationWindow?.show()
    verificationWindow?.focus()
  })

  verificationWindow.webContents.on('did-start-navigation', (_event, navigationUrl, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return
    updateVerificationWindowSnapshot({
      currentUrl: navigationUrl || readVerificationWindowUrl(verificationWindow),
    })
  })

  verificationWindow.webContents.on('did-finish-load', () => {
    updateVerificationWindowSnapshot({
      currentUrl: readVerificationWindowUrl(verificationWindow),
    })
  })

  verificationWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame) return
    updateVerificationWindowSnapshot({
      currentUrl: validatedURL || readVerificationWindowUrl(verificationWindow),
      lastError: `(${errorCode}) ${errorDescription}`,
    })
  })

  verificationWindow.on('closed', () => {
    verificationWindow = null
  })

  void verificationWindow.loadURL(options.url).catch((error) => {
    updateVerificationWindowSnapshot({
      currentUrl: readVerificationWindowUrl(verificationWindow),
      lastError: error instanceof Error ? error.message : String(error),
    })
    console.warn('[VerificationWindow] Navigation failed after the window opened:', error)
  })
}

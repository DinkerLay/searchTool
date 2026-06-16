import electron, { type BrowserWindow as ElectronBrowserWindow } from 'electron'
import type { SearchAction, SearchEngineId } from '../core/types.ts'

const { BrowserWindow } = electron

export type BrowserViewMode = 'hidden' | 'dock' | 'window'
export type BrowserViewEngine = SearchEngineId | 'fetch'
export type BrowserViewAction = SearchAction | 'read'
export type BrowserViewSource = 'search' | 'fetch'

export interface BrowserViewSnapshot {
  active: boolean
  mode: BrowserViewMode
  engine?: BrowserViewEngine
  action?: BrowserViewAction
  url?: string
  partition?: string
  status?: string
  message?: string
  proxyMode?: 'system' | 'none'
  resolvedProxy?: string
  updatedAt: number
}

function createInitialSnapshot(): BrowserViewSnapshot {
  return {
    active: false,
    mode: 'hidden',
    updatedAt: Date.now(),
  }
}

class BrowserViewManager {
  private snapshots: Record<BrowserViewSource, BrowserViewSnapshot> = {
    search: createInitialSnapshot(),
    fetch: createInitialSnapshot(),
  }
  private debugWindow: ElectronBrowserWindow | null = null

  getMode(): BrowserViewMode {
    const mode = process.env.SEARCH_BROWSER_VIEW
    if (mode === 'dock' || mode === 'window') return mode
    return 'hidden'
  }

  update(partial: Partial<BrowserViewSnapshot>): void
  update(source: BrowserViewSource, partial: Partial<BrowserViewSnapshot>): void
  update(sourceOrPartial: BrowserViewSource | Partial<BrowserViewSnapshot>, maybePartial?: Partial<BrowserViewSnapshot>): void {
    const source = typeof sourceOrPartial === 'string' ? sourceOrPartial : 'search'
    const partial = typeof sourceOrPartial === 'string' ? (maybePartial || {}) : sourceOrPartial

    this.snapshots = {
      ...this.snapshots,
      [source]: {
        ...this.snapshots[source],
        mode: this.getMode(),
        ...partial,
        updatedAt: Date.now(),
      },
    }
  }

  getSnapshot(source: BrowserViewSource = 'search'): BrowserViewSnapshot {
    return { ...this.snapshots[source] }
  }

  async attachDebugWindow(_source: ElectronBrowserWindow, url: string): Promise<void> {
    if (this.getMode() !== 'window') return
    if (this.debugWindow && !this.debugWindow.isDestroyed()) {
      this.debugWindow.close()
    }
    this.debugWindow = new BrowserWindow({
      width: 1200,
      height: 820,
      title: 'Chat2API Browser View',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true,
      },
    })
    await this.debugWindow.loadURL(url)
  }
}

export const browserViewManager = new BrowserViewManager()

import { BrowserWindow } from 'electron'
import { SearchAction, SearchEngineId } from '../core/types'

export type BrowserViewMode = 'hidden' | 'dock' | 'window'
export type BrowserViewEngine = SearchEngineId | 'fetch'
export type BrowserViewAction = SearchAction | 'read'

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

class BrowserViewManager {
  private snapshot: BrowserViewSnapshot = {
    active: false,
    mode: 'hidden',
    updatedAt: Date.now(),
  }
  private debugWindow: BrowserWindow | null = null

  getMode(): BrowserViewMode {
    const mode = process.env.SEARCH_BROWSER_VIEW
    if (mode === 'dock' || mode === 'window') return mode
    return 'hidden'
  }

  update(partial: Partial<BrowserViewSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      mode: this.getMode(),
      ...partial,
      updatedAt: Date.now(),
    }
  }

  getSnapshot(): BrowserViewSnapshot {
    return { ...this.snapshot }
  }

  async attachDebugWindow(_source: BrowserWindow, url: string): Promise<void> {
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

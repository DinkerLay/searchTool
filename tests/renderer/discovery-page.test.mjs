import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

test('search route renders the shared Discovery workspace shell', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')
  const discoveryPage = readFileSync(join(root, 'src/extensions/discovery/renderer/pages/Discovery.tsx'), 'utf8')
  const searchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/SearchTab.tsx'), 'utf8')
  const aiSearchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/AiSearchTab.tsx'), 'utf8')
  const fetchTab = readFileSync(join(root, 'src/extensions/discovery/renderer/tabs/FetchTab.tsx'), 'utf8')

  assert.match(searchPage, /return <Discovery/)
  assert.match(discoveryPage, /TabsTrigger value="search"/)
  assert.match(discoveryPage, /TabsTrigger value="ai-search"/)
  assert.match(discoveryPage, /TabsTrigger value="fetch"/)
  assert.match(searchTab, /export function SearchTab/)
  assert.match(aiSearchTab, /export function AiSearchTab/)
  assert.match(fetchTab, /export function FetchTab/)
})

test('discovery search page exposes model refresh and advanced search parameter controls', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')

  assert.match(searchPage, /Refresh models/)
  assert.match(searchPage, /unavailable/)
  assert.match(searchPage, /Language/)
  assert.match(searchPage, /Region/)
  assert.match(searchPage, /Date window/)
  assert.match(searchPage, /Site filter/)
  assert.match(searchPage, /File type/)
  assert.match(searchPage, /Timeout \(ms\)/)
})

test('discovery fetch page exposes dedicated timeout control', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')

  assert.match(searchPage, /fetchTimeoutMs/)
  assert.match(searchPage, /Timeout \(ms\)/)
})

test('discovery fetch page renders fetch attribution, action log, and quality metadata', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')

  assert.match(searchPage, /fetchResult\.publisher/)
  assert.match(searchPage, /fetchResult\.original_source_url/)
  assert.match(searchPage, /fetchResult\.actions_taken/)
  assert.match(searchPage, /fetchResult\.quality/)
  assert.match(searchPage, /Publisher/)
  assert.match(searchPage, /Original source/)
  assert.match(searchPage, /Actions taken/)
  assert.match(searchPage, /Quality/)
})

test('discovery fetch page observes the fetch browser view status surface', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')

  assert.match(searchPage, /source=fetch/)
  assert.match(searchPage, /Fetch Browser View/)
  assert.match(searchPage, /fetchBrowserView/)
})

test('captcha verification uses an in-app verification window instead of the system browser', () => {
  const searchPage = readFileSync(join(root, 'src/renderer/src/pages/Search.tsx'), 'utf8')
  const preload = readFileSync(join(root, 'src/preload/index.ts'), 'utf8')
  const channels = readFileSync(join(root, 'src/main/ipc/channels.ts'), 'utf8')
  const handlers = readFileSync(join(root, 'src/main/ipc/handlers.ts'), 'utf8')
  const rendererTypes = readFileSync(join(root, 'src/renderer/src/types/electron.d.ts'), 'utf8')

  assert.match(searchPage, /openVerificationWindow/)
  assert.match(searchPage, /useEffect\(\(\) => \{[\s\S]*captchaNoticeSource !== 'fetch'[\s\S]*captchaNotice[\s\S]*openCaptchaVerificationWindow\(\)/)
  assert.match(searchPage, /window\.electronAPI\?\.app\?\.openVerificationWindow/)
  assert.doesNotMatch(searchPage, /openExternal\?\.\(captchaNotice\.verify_url!\)/)
  assert.match(searchPage, /Open Verification Window/)
  assert.match(preload, /openVerificationWindow:/)
  assert.match(channels, /APP_OPEN_VERIFICATION_WINDOW: 'app:openVerificationWindow'/)
  assert.match(handlers, /ipcMain\.handle\(IpcChannels\.APP_OPEN_VERIFICATION_WINDOW/)
  assert.match(rendererTypes, /openVerificationWindow: \(payload: VerificationWindowRequest\) => Promise<void>/)
})

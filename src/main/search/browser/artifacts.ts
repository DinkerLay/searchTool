import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { app } from 'electron'
import { SearchAction, SearchEngineId } from '../core/types'

export async function writeSearchArtifact(args: {
  engine: SearchEngineId
  action: SearchAction
  requestId: string
  html?: string
  screenshot?: Buffer
  results?: unknown
}): Promise<{ htmlPath?: string; screenshotPath?: string; resultsPath?: string }> {
  const enabled = process.env.SEARCH_E2E_ARTIFACTS === '1' || process.env.SEARCH_ARTIFACTS === '1'
  if (!enabled) return {}

  const baseDir = join(app.getPath('temp'), 'chat2api-search-artifacts', args.requestId, `${args.engine}-${args.action}`)
  await mkdir(baseDir, { recursive: true })

  const paths: { htmlPath?: string; screenshotPath?: string; resultsPath?: string } = {}
  if (args.html) {
    paths.htmlPath = join(baseDir, 'page.html')
    await writeFile(paths.htmlPath, args.html, 'utf8')
  }
  if (args.screenshot) {
    paths.screenshotPath = join(baseDir, 'page.png')
    await writeFile(paths.screenshotPath, args.screenshot)
  }
  if (args.results !== undefined) {
    paths.resultsPath = join(baseDir, 'results.json')
    await writeFile(paths.resultsPath, JSON.stringify(args.results, null, 2), 'utf8')
  }
  return paths
}


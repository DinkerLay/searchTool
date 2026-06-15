import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  DEFAULT_DISCOVERY_AI_MODELS,
  resolveDiscoveryModelSelection,
} from '../../../src/extensions/discovery/shared/modelPresets.ts'

const root = process.cwd()

test('keeps available preset models selected', () => {
  const resolved = resolveDiscoveryModelSelection(
    ['deepseek-v4-pro-search', 'Qwen3.6-Plus', 'Auto'],
    DEFAULT_DISCOVERY_AI_MODELS,
  )

  assert.deepEqual(resolved.selected, [
    'deepseek-v4-pro-search',
    'Qwen3.6-Plus',
    'Auto',
  ])
  assert.deepEqual(resolved.unavailable, [
    'deepseek-v4-pro-think-search',
  ])
})

test('marks stale preset models unavailable instead of dropping them', () => {
  const resolved = resolveDiscoveryModelSelection(
    ['Auto'],
    ['deepseek-v4-pro-search', 'Auto'],
  )

  assert.deepEqual(resolved.selected, ['Auto'])
  assert.deepEqual(resolved.unavailable, ['deepseek-v4-pro-search'])
})

test('default app config includes discovery defaults', () => {
  const storeTypesSource = readFileSync(join(root, 'src/main/store/types.ts'), 'utf8')
  const storeSource = readFileSync(join(root, 'src/main/store/store.ts'), 'utf8')

  assert.match(storeTypesSource, /discovery: DiscoveryConfig/)
  assert.match(storeTypesSource, /discovery:\s*DEFAULT_DISCOVERY_CONFIG/)
  assert.match(storeSource, /discovery:\s*normalizeDiscoveryConfig\(rawConfig\.discovery\)/)
})

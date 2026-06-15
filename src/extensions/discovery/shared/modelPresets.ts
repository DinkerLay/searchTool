import { DEFAULT_DISCOVERY_AI_MODELS } from './types.ts'

export interface DiscoveryModelSelection {
  selected: string[]
  unavailable: string[]
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.map(value => value.trim()).filter(Boolean)))
}

export { DEFAULT_DISCOVERY_AI_MODELS }

export function resolveDiscoveryModelSelection(
  availableModels: string[],
  requestedModels: string[] = DEFAULT_DISCOVERY_AI_MODELS,
): DiscoveryModelSelection {
  const available = new Set(dedupeStrings(availableModels))
  const requested = dedupeStrings(requestedModels)
  const selected = requested.filter(model => available.has(model))
  const unavailable = requested.filter(model => !available.has(model))

  return {
    selected: selected.length > 0 ? selected : dedupeStrings(availableModels).slice(0, 1),
    unavailable,
  }
}

import { SearchEngineId } from './types'

type CircuitState = {
  failures: number
  openedAt: number
}

export class SearchCircuitBreaker {
  private states = new Map<SearchEngineId, CircuitState>()

  constructor(
    private readonly threshold: number = 3,
    private readonly cooldownMs: number = 60_000
  ) {}

  canRun(engine: SearchEngineId): boolean {
    const state = this.states.get(engine)
    if (!state) return true
    if (state.failures < this.threshold) return true
    if (Date.now() - state.openedAt > this.cooldownMs) {
      this.states.delete(engine)
      return true
    }
    return false
  }

  recordSuccess(engine: SearchEngineId): void {
    this.states.delete(engine)
  }

  recordFailure(engine: SearchEngineId): void {
    const state = this.states.get(engine) || { failures: 0, openedAt: 0 }
    const failures = state.failures + 1
    this.states.set(engine, {
      failures,
      openedAt: failures >= this.threshold ? Date.now() : state.openedAt,
    })
  }

  stats(): Record<string, { failures: number; openedAt: number; open: boolean }> {
    const out: Record<string, { failures: number; openedAt: number; open: boolean }> = {}
    for (const [engine, state] of this.states.entries()) {
      out[engine] = {
        ...state,
        open: state.failures >= this.threshold && Date.now() - state.openedAt <= this.cooldownMs,
      }
    }
    return out
  }
}


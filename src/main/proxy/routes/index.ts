/**
 * Proxy Service Module - Route Index
 * Export all routes
 */

import chatRouter from './chat'
import modelsRouter from './models'
import completionsRouter from './completions'
import searchRouter from './search'
import discoveryRoutes from '../../../extensions/discovery/main/routes/index.ts'

const additionalRoutes = discoveryRoutes

export {
  chatRouter,
  modelsRouter,
  completionsRouter,
  searchRouter,
}

export default [
  chatRouter,
  modelsRouter,
  completionsRouter,
  searchRouter,
  ...additionalRoutes,
]

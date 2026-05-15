#!/usr/bin/env node

process.env.SEARCH_E2E_REAL = process.env.SEARCH_E2E_REAL || '1'
process.env.SEARCH_E2E_ARTIFACTS = process.env.SEARCH_E2E_ARTIFACTS || '1'
process.env.SEARCH_DEV_E2E_ENGINES = process.env.SEARCH_DEV_E2E_ENGINES || 'bing,baidu,duckduckgo,google,yandex,ecosia'
process.env.SEARCH_DEV_E2E_ACTIONS = process.env.SEARCH_DEV_E2E_ACTIONS || 'search'

require('./search_dev_e2e')

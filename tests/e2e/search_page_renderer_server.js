#!/usr/bin/env node

const { resolve } = require('node:path')

async function main() {
  const { createServer } = await import('vite')
  const react = (await import('@vitejs/plugin-react')).default

  const host = process.env.SEARCH_PAGE_E2E_RENDERER_HOST || '127.0.0.1'
  const port = Number(process.env.SEARCH_PAGE_E2E_RENDERER_PORT || 5173)

  const server = await createServer({
    root: resolve(process.cwd(), 'src/renderer'),
    plugins: [react()],
    resolve: {
      alias: {
        '@': resolve(process.cwd(), 'src/renderer/src'),
      },
    },
    server: {
      host,
      port,
      strictPort: false,
    },
    clearScreen: false,
  })

  await server.listen()

  const resolved = server.resolvedUrls?.local?.[0] || `http://${host}:${port}/`
  console.log(`RENDERER_URL ${resolved}`)

  const shutdown = async () => {
    await server.close()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

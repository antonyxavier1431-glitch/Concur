import { Readable } from 'node:stream'
import { defineConfig, loadEnv } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import api from './netlify/functions/api.mjs'

export default defineConfig(({ mode }) => {
  const config = loadEnv(mode, process.cwd(), [
    'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_',
  ])
  function configure(server) {
    for (const [name, value] of Object.entries(config)) {
      process.env[name] ??= value
    }
    server.middlewares.use('/api', async (incoming, outgoing) => {
      try {
        const localUrl = new URL(incoming.url, 'http://localhost')
        const request = new Request('http://localhost/api' + localUrl.search, {
          method: incoming.method,
          headers: incoming.headers,
          ...(!['GET', 'HEAD'].includes(incoming.method) && {
            body: Readable.toWeb(incoming),
            duplex: 'half',
          }),
        })
        const response = await api(request)
        outgoing.writeHead(response.status, Object.fromEntries(response.headers))
        outgoing.end(Buffer.from(await response.arrayBuffer()))
      } catch {
        outgoing.writeHead(500, { 'Content-Type': 'application/json' })
        outgoing.end(JSON.stringify({ error: 'API indisponível.' }))
      }
    })
  }
  return {
    plugins: [
      { name: 'concur-api', configureServer: configure, configurePreviewServer: configure },
      viteStaticCopy({
        targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(directory => ({
          src: 'node_modules/pdfjs-dist/' + directory,
          dest: 'pdf-assets',
        })),
      }),
    ],
  }
})

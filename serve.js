import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const port = Number(process.env.PORT ?? 4173)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Choose a port from 1 to 65535.')
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', md: 'text/plain', csv: 'text/csv', woff2: 'font/woff2' }

createServer(async (req, res) => {
  const reply = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'text/plain' })
    res.end(body)
  }
  if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'Read only')
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)) return reply(403, 'Local only')
  const path = req.url.split('?')[0]
  const name = path === '/' ? 'index.html' : path.slice(1)
  if (!/^(index\.html|docs\/methodology\.md|examples\/[a-z-]+\.csv|(?:lib|app)\/[a-z-]+\.(js|css|svg|woff2))$/.test(name)) {
    return reply(404, 'Missing file')
  }
  try {
    const data = await readFile(new URL(name, import.meta.url))
    res.writeHead(200, {
      'Content-Type': types[name.split('.').pop()] + (name.endsWith('.woff2') ? '' : '; charset=utf-8'),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY'
    })
    res.end(data)
  } catch {
    reply(404, 'Missing file')
  }
}).listen(port, '127.0.0.1', () => console.log('TradingRail is ready at http://127.0.0.1:' + port))

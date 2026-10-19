import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const demo = process.argv.includes('--demo')
const dir = resolve(root, demo ? 'dist/web-demo' : 'dist/web')
const port = Number(process.env.WEB_PREVIEW_PORT || (demo ? 8791 : 8790))
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.task': 'application/octet-stream', '.ico': 'image/x-icon' }
await stat(resolve(dir, 'index.html')).catch(() => { throw new Error('请先运行 pnpm build:web 或 pnpm build:web:demo。') })
createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return }
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    let path = resolve(dir, `.${pathname}`)
    if (path !== dir && !path.startsWith(dir + sep)) { res.writeHead(403).end(); return }
    try { if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html'); await stat(path) }
    catch { if (extname(pathname)) { res.writeHead(404).end(); return }; path = resolve(dir, 'index.html') }
    res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
    res.setHeader('Cache-Control', extname(path) === '.html' ? 'no-store' : 'public, max-age=3600')
    if (req.method === 'HEAD') res.end(); else createReadStream(path).pipe(res)
  } catch { res.writeHead(400).end() }
}).listen(port, '127.0.0.1', () => console.log(`小咪约妆${demo ? '演示' : '生产'}预览：http://127.0.0.1:${port}/`))

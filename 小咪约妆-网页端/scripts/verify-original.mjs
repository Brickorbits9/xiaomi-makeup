import { createHash } from 'node:crypto'
import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const source = resolve(root, '../小咪约妆')
const manifest = JSON.parse(await readFile(resolve(root, 'docs/web/original-source-sha256.json'), 'utf8'))
const skip = new Set(['.git', 'node_modules', '.pnpm-store', '.codex-doc-review', '.codex-backups', 'unpackage', 'dist'])
const changes = []
for (const [name, expected] of Object.entries(manifest)) {
  try {
    const actual = createHash('sha256').update(await readFile(resolve(source, name))).digest('hex')
    if (actual !== expected) changes.push(name)
  } catch { changes.push(name) }
}
async function visit(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (skip.has(entry.name) || entry.isSymbolicLink()) continue
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) await visit(path)
    else if (entry.isFile() && !(relative(source, path) in manifest)) changes.push(`新增：${relative(source, path)}`)
  }
}
await visit(source)
if (changes.length) {
  console.error('原小程序文件与开始时不同，请核查，未自动回写：', changes)
  process.exitCode = 1
} else console.log(`PASS 原小程序 ${Object.keys(manifest).length} 个文件 SHA-256 及文件清单保持不变。`)

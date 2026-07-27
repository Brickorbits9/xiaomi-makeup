import { build } from 'esbuild'
import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const functions = ['auth', 'discover', 'artist', 'verification', 'content', 'order', 'message', 'review', 'admin']

await rm(resolve(root, 'dist'), { recursive: true, force: true })
for (const name of functions) {
  const outdir = resolve(root, 'dist', name)
  await mkdir(outdir, { recursive: true })
  await build({ entryPoints: [resolve(root, 'functions', name, 'index.ts')], outfile: resolve(outdir, 'index.js'), bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['wx-server-sdk'], sourcemap: true })
  await writeFile(resolve(outdir, 'package.json'), JSON.stringify({ name: `aphro-${name}`, version: '1.0.0', main: 'index.js', dependencies: { 'wx-server-sdk': '^3.0.1' } }, null, 2))
}
await cp(resolve(root, 'database.indexes.json'), resolve(root, 'dist', 'database.indexes.json'))


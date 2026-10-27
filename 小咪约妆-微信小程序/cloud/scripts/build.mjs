import { build } from 'esbuild'
import { access, cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const functions = ['auth', 'legal', 'public', 'publisher', 'feedback', 'admin', 'assistant', 'booking', 'calendar', 'customer', 'notification', 'operations', 'reminder']
await rm(resolve(root, 'dist'), { recursive: true, force: true })
for (const name of functions) { const outdir = resolve(root, 'dist', name); await mkdir(outdir, { recursive: true }); await build({ entryPoints: [resolve(root, 'functions', name, 'index.ts')], outfile: resolve(outdir, 'index.js'), bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['wx-server-sdk'], sourcemap: true }); await writeFile(resolve(outdir, 'package.json'), JSON.stringify({ name: `makeup-tool-${name}`, version: '1.0.0', main: 'index.js', dependencies: { 'wx-server-sdk': '^3.0.1' } }, null, 2)); const config = resolve(root, 'functions', name, 'config.json'); try { await access(config); await cp(config, resolve(outdir, 'config.json')) } catch (error) { if (error.code !== 'ENOENT') throw error } }
await cp(resolve(root, 'database.indexes.json'), resolve(root, 'dist', 'database.indexes.json'))
await cp(resolve(root, 'database.rules.deny-direct.json'), resolve(root, 'dist', 'database.rules.deny-direct.json'))

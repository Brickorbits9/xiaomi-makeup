import { build } from 'esbuild'
import { readFile, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = resolve(serverRoot, 'dist')
const packageJson = JSON.parse(await readFile(resolve(serverRoot, 'package.json'), 'utf8'))

// This fixed generated directory is the only cleanup target; old platform routes must not ship.
await rm(outputRoot, { recursive: true, force: true })
await build({
  entryPoints: {
    index: resolve(serverRoot, 'src/index.ts'),
    'assistant-gateway': resolve(serverRoot, 'src/assistant-gateway.ts'),
  },
  outdir: outputRoot,
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  sourcemap: true,
  // Keep runtime libraries installed normally; compile the TypeScript workspace contracts into each entry.
  external: Object.keys(packageJson.dependencies).filter((name) => !name.startsWith('@makeup-tool/')),
})

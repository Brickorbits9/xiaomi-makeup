import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Read-only: validates only dist/web, never buys resources or publishes files.
const script = fileURLToPath(new URL('./check-web-release.mjs', import.meta.url))
const args = [script, '--pages', '--online-ready']
if (process.argv.includes('--drag-drop')) args.push('--drag-drop')
const result = spawnSync(process.execPath, args, { stdio: 'inherit' })
process.exit(result.status ?? 1)

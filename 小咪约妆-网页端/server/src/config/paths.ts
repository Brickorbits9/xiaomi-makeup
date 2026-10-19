import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function findProjectRoot(): string {
  let current = dirname(fileURLToPath(import.meta.url))
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current
    const parent = dirname(current)
    if (parent === current) throw new Error('无法定位项目根目录，请保留完整项目结构')
    current = parent
  }
}

export const projectRoot = findProjectRoot()
export const uploadRoot = resolve(projectRoot, 'server/uploads')

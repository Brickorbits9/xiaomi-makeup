import { readFile, writeFile, mkdir, readdir, access } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const exampleOnly = process.argv.includes('--example')
let envId = exampleOnly ? '' : process.env.CLOUDBASE_ENV_ID || process.env.VITE_CLOUDBASE_ENV_ID || ''
if (!exampleOnly)
{
  try
  {
    const file = await readFile(resolve(root, '.env.web.local'), 'utf8')
    if (!envId) envId = file.match(/^VITE_CLOUDBASE_ENV_ID=(.*)$/m)?.[1].trim() || ''
  }
  catch (error)
  {
    if (error.code !== 'ENOENT') throw error
  }
}
if (envId && !/^[a-zA-Z0-9_-]{3,100}$/.test(envId)) throw new Error('云环境 ID 格式不正确。')
const names = ['auth', 'legal', 'public', 'publisher', 'feedback', 'admin', 'assistant', 'booking', 'calendar', 'customer', 'notification', 'operations', 'reminder', 'analytics', 'favorites']
const functions = []
for (const name of names) {
  let triggers
  try { triggers = JSON.parse(await readFile(resolve(root, 'cloud/functions', name, 'config.json'), 'utf8')).triggers } catch (error) { if (error.code !== 'ENOENT') throw error }
  functions.push({ name, handler: 'index.main', runtime: 'Nodejs20.19', timeout: name === 'reminder' ? 300 : name === 'assistant' ? 30 : 20, memorySize: 256, installDependency: true, ...(triggers ? { triggers } : {}) })
}
const config = { envId: envId || 'REPLACE_WITH_REAL_ENV_ID', functionRoot: './cloud/dist', functions }
const dest = resolve(root, envId ? 'cloudbaserc.json' : 'deploy/cloudbaserc.example.json')
await mkdir(resolve(root, 'deploy'), { recursive: true })
await writeFile(dest, JSON.stringify(config, null, 2) + '\n')
console.log(`${envId ? '已生成本机正式配置' : '尚未配置环境，仅生成示例'}：${dest}；不会执行远程部署。`)

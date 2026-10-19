import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const demo = process.argv.includes('--demo')
const env = { ...process.env, VITE_DATA_MODE: demo ? 'demo' : 'cloud', VITE_ASSISTANT_API_BASE_URL: '', VITE_WEB_PHONE_LOGIN_ENABLED: process.env.VITE_WEB_PHONE_LOGIN_ENABLED || 'false' }
const allowed = new Set(['VITE_CLOUDBASE_ENV_ID', 'VITE_CLOUDBASE_REGION', 'VITE_CLOUDBASE_PUBLISHABLE_KEY', 'VITE_API_BASE_URL', 'VITE_ASSISTANT_API_BASE_URL', 'VITE_WEB_PHONE_LOGIN_ENABLED'])
try {
  for (const line of (await readFile(resolve(root, '.env.web.local'), 'utf8')).split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/)
    if (match && allowed.has(match[1])) env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
  }
} catch (error) { if (error.code !== 'ENOENT') throw error }
if (demo) env.VITE_ASSISTANT_API_BASE_URL = ''
const result = spawnSync('pnpm', ['--filter', '@makeup-tool/miniapp', 'exec', 'uni', 'build', '-p', 'h5', '--mode', demo ? 'demo' : 'production'], { cwd: root, env, stdio: 'inherit' })
if (result.status !== 0) process.exit(result.status || 1)
const dest = resolve(root, demo ? 'dist/web-demo' : 'dist/web')
await mkdir(resolve(root, 'dist'), { recursive: true })
await rm(dest, { recursive: true, force: true })
await cp(resolve(root, 'apps/miniapp/dist/build/h5'), dest, { recursive: true })
await cp(resolve(root, 'deploy/cloudflare/_headers'), resolve(dest, '_headers'))
await writeFile(resolve(dest, 'release.json'), JSON.stringify({ product: '小咪约妆', englishName: 'Milow Make-Up', mode: demo ? 'demo' : 'cloud', builtAt: new Date().toISOString(), environmentConfigured: Boolean(env.VITE_CLOUDBASE_ENV_ID?.trim()), publishableKeyConfigured: Boolean(env.VITE_CLOUDBASE_PUBLISHABLE_KEY?.trim()), region: env.VITE_CLOUDBASE_REGION || 'ap-shanghai', auth: { emailOtp: true, phoneOtp: env.VITE_WEB_PHONE_LOGIN_ENABLED === 'true' }, camera: 'HTTPS or localhost required', note: demo ? '本机独立演示，不代表线上真实账户或数据' : '首发采用邮箱验证码；上线须完成云环境、邮件、安全来源和真实验收' }, null, 2))
console.log(`PASS 网页${demo ? '演示' : '生产'}产物：${dest}`)

import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const errors = []
const notes = []

async function walk(directory) {
  const entries = await readdir(directory)
  const files = []
  for (const entry of entries) {
    const path = resolve(directory, entry)
    const info = await stat(path)
    if (info.isDirectory()) files.push(...await walk(path))
    else files.push(path)
  }
  return files
}

const pagesJson = JSON.parse(await readFile(resolve(root, 'apps/miniapp/src/pages.json'), 'utf8'))
if (!Array.isArray(pagesJson.pages) || pagesJson.pages.length < 13) errors.push('核心页面数量不足 13')
for (const page of pagesJson.pages) {
  const file = resolve(root, 'apps/miniapp/src', `${page.path}.vue`)
  try { await stat(file) } catch { errors.push(`路由缺少页面文件：${page.path}`) }
}
for (const tab of pagesJson.tabBar?.list ?? []) {
  if (!pagesJson.pages.some((page) => page.path === tab.pagePath)) errors.push(`Tab 路由未注册：${tab.pagePath}`)
}

const sourceFiles = (await walk(resolve(root, 'apps/miniapp/src'))).filter((file) => /\.(ts|vue|scss)$/.test(file))
const cloudFiles = (await walk(resolve(root, 'cloud'))).filter((file) => /\.(ts|mjs)$/.test(file))
const sourceEntries = await Promise.all(sourceFiles.map(async (file) => ({ file, content: await readFile(file, 'utf8') })))
const source = sourceEntries.map((entry) => entry.content).join('\n')
const cloudSource = (await Promise.all(cloudFiles.map((file) => readFile(file, 'utf8')))).join('\n')

for (const entry of sourceEntries.filter(({ file }) => file.endsWith('.vue'))) {
  for (const tag of ['template', 'script', 'style']) {
    const opens = entry.content.match(new RegExp(`<${tag}(?:\\s|>)`, 'g'))?.length ?? 0
    const closes = entry.content.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0
    const invalid = tag === 'template' ? opens !== closes : opens !== 1 || closes !== 1
    if (invalid) errors.push(`Vue SFC 区块异常：${entry.file} (${tag} ${opens}/${closes})`)
  }
}

const knownRoutes = new Set(pagesJson.pages.map((page) => page.path))
for (const match of source.matchAll(/["']\/(pages\/[a-z0-9_/-]+)["']/g)) {
  if (!knownRoutes.has(match[1])) errors.push(`源码引用未注册路由：${match[1]}`)
}

for (const token of ['--aphro-ivory', '--aphro-paper', '--aphro-gold', '--aphro-graphite', '--aphro-risk']) {
  if (!source.includes(token)) errors.push(`设计令牌缺失：${token}`)
}
if (/requestPayment\s*\(/.test(source + cloudSource)) errors.push('MVP 禁止调用真实支付 SDK')
if (/uniCloud\./.test(source)) errors.push('客户端应使用微信 CloudBase 适配层，不应直接调用 uniCloud')
if (!source.includes('测试流程，不产生真实支付')) errors.push('缺少模拟支付显著提示')
if (!source.includes('订单会话')) errors.push('缺少订单内消息边界文案')

const cloudDomains = ['auth', 'discover', 'artist', 'verification', 'content', 'order', 'message', 'review', 'admin']
for (const domain of cloudDomains) {
  try { await stat(resolve(root, 'cloud/functions', domain, 'index.ts')) } catch { errors.push(`云函数域缺失：${domain}`) }
}

notes.push(`已注册页面：${pagesJson.pages.length}`)
notes.push(`底部导航：${pagesJson.tabBar?.list?.length ?? 0}`)
notes.push(`客户端源码文件：${sourceFiles.length}`)
notes.push(`云函数域：${cloudDomains.length}`)

if (errors.length) {
  console.error(errors.map((error) => `FAIL ${error}`).join('\n'))
  process.exitCode = 1
} else {
  console.log(notes.map((note) => `PASS ${note}`).join('\n'))
  console.log('PASS 页面、设计令牌、支付边界、消息边界与云函数结构静态检查通过')
}

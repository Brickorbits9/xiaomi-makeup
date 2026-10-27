import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..'); const errors = []; const notes = []
async function walk(directory) { const entries = await readdir(directory); const files = []; for (const entry of entries) { if (['node_modules', 'dist'].includes(entry)) continue; const path = resolve(directory, entry); const info = await stat(path); if (info.isDirectory()) files.push(...await walk(path)); else files.push(path) } return files }
const pagesJson = JSON.parse(await readFile(resolve(root, 'apps/miniapp/src/pages.json'), 'utf8'))
const expectedTabs = ['pages/home/index', 'pages/works/index', 'pages/publish/index', 'pages/profile/index']; const forbiddenRoutes = ['orders', 'order/detail', 'chat', 'messages', 'review', 'favorites', 'studio/availability']
const expectedPages = [...expectedTabs, 'pages/works/detail', 'pages/artist/index', 'pages/publisher/apply', 'pages/publisher/editor', 'pages/admin/index', 'pages/feedback/index', 'pages/legal/index', 'pages/match/index', 'pages/booking/create', 'pages/booking/index', 'pages/workspace/index', 'pages/workspace/calendar', 'pages/workspace/clients', 'pages/admin/operations', 'pages/account/login', 'pages/account/phone', 'pages/campaign/index']
expectedPages.push('pages/style/index', 'pages/campus/index')
const registeredPages = pagesJson.pages.map((page) => page.path)
if (pagesJson.pages.length !== expectedPages.length) errors.push(`页面数量应为 ${expectedPages.length}（含需求匹配），实际 ${pagesJson.pages.length}`)
for (const path of expectedPages) if (!registeredPages.includes(path)) errors.push(`必要页面未注册：${path}`)
if (new Set(registeredPages).size !== registeredPages.length) errors.push('页面路由重复注册')
if (JSON.stringify((pagesJson.tabBar?.list ?? []).map((item) => item.pagePath)) !== JSON.stringify(expectedTabs)) errors.push('底部导航必须为：首页、发现、工作台、我的')
for (const page of pagesJson.pages) { try { await stat(resolve(root, 'apps/miniapp/src', `${page.path}.vue`)) } catch { errors.push(`路由缺少页面文件：${page.path}`) } }
for (const path of forbiddenRoutes) if (JSON.stringify(pagesJson).includes(path)) errors.push(`旧业务路由仍被注册：${path}`)
const sourceFiles = (await walk(resolve(root, 'apps/miniapp/src'))).filter((file) => /\.(ts|vue|scss|json)$/.test(file)); const sourceEntries = await Promise.all(sourceFiles.map(async (file) => ({ file, content: await readFile(file, 'utf8') }))); const source = sourceEntries.map((entry) => entry.content).join('\n')
for (const entry of sourceEntries.filter(({ file }) => file.endsWith('.vue'))) { for (const tag of ['template', 'script', 'style']) { const opens = entry.content.match(new RegExp(`<${tag}(?:\\s|>)`, 'g'))?.length ?? 0; const closes = entry.content.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0; const valid = tag === 'template' ? opens === closes && (opens > 0 || entry.file.endsWith('/App.vue')) : tag === 'style' ? opens === closes && opens <= 1 : opens === 1 && closes === 1; if (!valid) errors.push(`Vue SFC 区块异常：${entry.file} (${tag} ${opens}/${closes})`) } }
const knownRoutes = new Set(pagesJson.pages.map((page) => page.path)); for (const match of source.matchAll(/["']\/(pages\/[a-z0-9_/-]+)["']/g)) if (!knownRoutes.has(match[1])) errors.push(`源码引用未注册路由：${match[1]}`)
for (const token of ['--makeup-bg', '--makeup-card', '--makeup-text', '--makeup-sky', '--makeup-sage', '--makeup-yellow', '--makeup-coral', '--makeup-error']) if (!source.includes(token)) errors.push(`设计令牌缺失：${token}`)
const visibleFiles = sourceEntries.filter(({ file }) => /pages|components|manifest|pages\.json|share/.test(file))
// 2026-10-10 用户指定：首页主视觉小字署名使用“小咪妆造”。仅允许这一处，应用身份仍为“小咪约妆”。
const visibleSource = visibleFiles.map((entry) => entry.file === resolve(root, 'apps/miniapp/src/pages/home/index.vue')
  ? entry.content.replace('<text class="home-brand__name" role="heading" aria-level="1">小咪妆造</text>', '')
  : entry.content).join('\n')
for (const oldName of ['Aphro', 'APHRO', 'Aphrodite', '一只咪约妆', '你的约妆空间', '约妆工具', '约妆咪', '小咪妆造']) if (visibleSource.includes(oldName)) errors.push(`用户可见源码仍包含旧名称：${oldName}`)
for (const forbiddenWord of ['模拟支付', '订单会话', '钱包', '会员等级', '立即下单', '发消息']) if (visibleSource.includes(forbiddenWord)) errors.push(`用户可见源码仍包含禁用业务文案：${forbiddenWord}`)
if (!source.includes('copyBrowserText(value)')) errors.push('缺少网页主动复制微信号实现')
if (!source.includes('tel:${encodeURIComponent(value)}')) errors.push('缺少网页主动拨打电话实现')
if (!source.includes('该化妆师暂未公开联系方式。')) errors.push('缺少未公开联系方式状态'); if (/getLocation|chooseLocation|scope\.userLocation/.test(source)) errors.push('小程序不应申请或调用位置权限')
if (/requestPayment\s*\(/.test(source)) errors.push('MVP 禁止调用支付 SDK')
if (!source.includes('toggleFavorite')) errors.push('缺少本地作品收藏实现')
if (!source.includes('pages/publish/index')) errors.push('缺少独立发布页面')
if (/#[fF]2[aA][dD]9[dD]|#[fF][bB][eE]4[dD][dD]|#[fF][fF][fF]8[fF]4/.test(source)) errors.push('客户端仍包含旧粉色主题色')
const serverApp = await readFile(resolve(root, 'server/src/app.ts'), 'utf8'); for (const path of ['/api/orders', '/api/messages', '/api/reviews', "app.use('/admin'"]) if (serverApp.includes(path)) errors.push(`服务端仍挂载旧入口：${path}`)
const expectedCloudDomains = ['auth', 'legal', 'public', 'publisher', 'feedback', 'admin', 'assistant', 'booking', 'calendar', 'customer', 'notification', 'operations', 'reminder']
for (const domain of expectedCloudDomains) { try { await stat(resolve(root, 'cloud/functions', domain, 'index.ts')) } catch { errors.push(`云函数域缺失：${domain}`) } }
for (const oldDomain of ['order', 'message', 'review', 'verification']) { try { await stat(resolve(root, 'cloud/functions', oldDomain, 'index.ts')); errors.push(`旧云函数仍存在：${oldDomain}`) } catch {} }
const apiAdapter = await readFile(resolve(root, 'apps/miniapp/src/services/api.ts'), 'utf8')
for (const path of ['/api/legal', '/api/public', '/api/feedback-reports', '/api/auth', '/api/publisher', '/api/uploads', '/api/admin', '/api/assistant']) if (!serverApp.includes(path)) errors.push(`服务端缺少统一入口：${path}`)
for (const path of ['/legal/status', '/public/catalog', '/feedback-reports', '/auth/wechat', '/publisher/profile', '/publisher/works', '/uploads', '/admin/', '/assistant', '/status', '/parse']) if (!apiAdapter.includes(path)) errors.push(`客户端缺少统一接口：${path}`)
const syncScript = await readFile(resolve(root, 'scripts/sync-desktop-delivery.sh'), 'utf8')
for (const rule of ["--include='.env.example'", "--exclude='.env'", "--exclude='.env.*'", "--exclude='server/uploads/'"]) if (!syncScript.includes(rule)) errors.push(`桌面同步缺少私有配置或上传保护：${rule}`)
notes.push(`已注册精简页面：${pagesJson.pages.length}`); notes.push(`底部导航：${pagesJson.tabBar.list.length}`); notes.push(`客户端源码文件：${sourceFiles.length}`)
notes.push(`必要云函数域：${expectedCloudDomains.length}`)
if (errors.length) { console.error(errors.map((error) => `FAIL ${error}`).join('\n')); process.exitCode = 1 } else { console.log(notes.map((note) => `PASS ${note}`).join('\n')); console.log('PASS 产品边界、旧名称、联系授权、定位权限与云函数结构检查通过') }

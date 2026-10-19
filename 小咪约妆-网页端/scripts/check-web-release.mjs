import { readFile, readdir, stat, lstat } from 'node:fs/promises'
import { resolve, extname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const mode = process.argv.includes('--demo') ? 'demo' : 'cloud'
const pages = process.argv.includes('--pages')
const online = process.argv.includes('--online-ready')
if (pages && mode === 'demo') throw new Error('Pages 正式发布禁止使用演示产物。')
const dir = resolve(root, mode === 'demo' ? 'dist/web-demo' : 'dist/web')
const release = JSON.parse(await readFile(resolve(dir, 'release.json'), 'utf8'))
if (release.mode !== mode) throw new Error('产物模式不正确。')
const files = []
async function walk(path) {
  for (const e of await readdir(path, { withFileTypes: true })) {
    const full = resolve(path, e.name)
    if ((await lstat(full)).isSymbolicLink()) throw new Error('公开产物不能包含指向其他目录的符号链接。')
    if (e.isDirectory()) await walk(full)
    else files.push(full)
  }
}
await walk(dir)
for (const file of files) {
  const path = relative(dir, file)
  if (/(?:^|\/)(?:\.env[^/]*|node_modules|\.git|cloud|server|docs|functions|cloudbaserc[^/]*\.json|wrangler[^/]*\.(?:jsonc?|toml)|server\.env[^/]*|deploy-metadata\.json)(?:\/|$)/i.test(path) || /\.(?:pem|key|p12|pfx|sqlite|log|map)$/i.test(path)) throw new Error(`产物包含不应公开的私有文件或依赖：${path}`)
  if (pages && ['_worker.js', '_worker.bundle'].includes(path)) throw new Error('本项目仅发布静态前端，不允许意外部署 Pages Worker。')
  if (['.js', '.html', '.json', '.css'].includes(extname(file))) {
    const content = await readFile(file, 'utf8')
    if (/sk-[a-zA-Z0-9]{24,}|AKID[a-zA-Z0-9]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content)) throw new Error('产物疑似包含私有密钥。')
    if (/sourceMappingURL=.*\.map/.test(content)) throw new Error('公开产物不应引用源映射。')
  }
}
await stat(resolve(dir, 'vision/face_landmarker.task'))
await stat(resolve(dir, 'vision/wasm/vision_wasm_internal.wasm'))
console.log(`PASS ${mode} 网页产物 ${files.length} 个文件：模式、必要模型及私有配置检查通过。`)
if (online && (release.mode !== 'cloud' || !release.environmentConfigured || !release.publishableKeyConfigured || release.region !== 'ap-shanghai' || release.auth?.emailOtp !== true)) throw new Error('正式云环境、公开应用 Key、上海地域或邮箱首发构建尚未配置；不能将未配置产物标记为可在线验收。')
if (pages) {
  const limit = process.argv.includes('--drag-drop') ? 1000 : 20_000
  if (files.length > limit) throw new Error(`Pages 当前上传方式最多 ${limit} 个文件，实际 ${files.length}。`)
  let largest = { bytes: 0, path: '' }
  for (const file of files) {
    const bytes = (await stat(file)).size
    if (bytes > 25 * 1024 * 1024) throw new Error(`Pages 单文件不能超过 25 MiB：${relative(dir, file)}`)
    if (bytes > largest.bytes) largest = { bytes, path: relative(dir, file) }
  }
  await stat(resolve(dir, '_headers'))
  console.log(`PASS Pages 静态目录限制：${files.length}/${limit} 个文件，最大 ${(largest.bytes / 1024 / 1024).toFixed(3)} MiB (${largest.path})。`)
}
if (online) console.log('仅静态发布前检查通过；仍须控制台配置、真实邮件与权限验收，不能据此宣称网站已经上线。')

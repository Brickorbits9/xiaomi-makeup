import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
const root = resolve('apps/miniapp/dist/build/mp-weixin')
// Runtime XiamiIcon always uses PNG. Keep editable SVG originals in source/H5,
// and leave avatar SVGs alone because their paths are persisted by older clients.
const icons = resolve(root, 'static/icons')
for (const name of await readdir(icons)) if (name.endsWith('.svg')) await rm(resolve(icons, name))
await rm(resolve(root, 'static/style/face-guide.svg'), { force: true })
async function walk(dir) {
  const result = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) result.push(...await walk(path))
    else result.push({ path, bytes: (await stat(path)).size })
  }
  return result
}
const files = await walk(root)
const total = files.reduce((sum, file) => sum + file.bytes, 0)
if (files.some(({ path }) => /\.(wasm|task)$/.test(path))) throw new Error('微信包不应包含网页视觉模型')
const page = await readFile(resolve(root, 'pages/style/index.js'), 'utf8')
if (/tasks-vision|vision_wasm|face_landmarker\.task/.test(page)) throw new Error('微信页面不应加载网页视觉依赖')
if (total > 2 * 1024 * 1024) throw new Error(`微信主包超过 2 MiB：${total} bytes`)
console.log(`PASS 微信主包 ${total} bytes / 2097152；无网页视觉模型；源图标已保留在项目源码`)

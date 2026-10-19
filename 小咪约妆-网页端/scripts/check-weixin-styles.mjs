import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const build = join(root, 'apps/miniapp/dist/build/mp-weixin')

async function collect(directory) {
  const files = []
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, item.name)
    if (item.isDirectory()) files.push(...await collect(path))
    else if (item.name.endsWith('.wxss')) files.push(relative(build, path))
  }
  return files.sort()
}

// Inspect emitted selectors, after uni-app platform conditions and Sass expansion.
// Attribute match operators and stars in declaration values are not selectors.
function unsupportedSelectors(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...withoutComments.matchAll(/([^{}]*)\{/g)]
    .map((match) => match[1].trim())
    .filter((selector) => !selector.startsWith('@'))
    .filter((selector) => {
      const plain = selector.replace(/\[[^\]]*\]/g, '').replace(/"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'/g, '')
      return plain.includes('*') || /[>+~]\s*:/.test(plain)
    })
}

async function main() {
  const files = await collect(build)
  if (!files.includes('app.wxss')) throw new Error('缺少微信构建的 app.wxss，请先完成小程序构建。')
  for (const file of files) {
    const selectors = unsupportedSelectors(await readFile(join(build, file), 'utf8'))
    if (selectors.length) throw new Error(`${file} 包含微信 WXSS 不支持的通配符或无元素伪类选择器：${selectors.join('，')}。请使用明确的类名，或将网页专用规则限定为 H5。`)
  }
  console.log(`PASS 微信构建样式选择器检查：${files.length} 个 WXSS 文件`)

  const configured = process.env.WECHAT_WXSS_COMPILER
  const candidates = configured ? [configured] : process.platform === 'darwin' ? [
    '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec/wcsc',
  ] : []
  let compiler
  for (const candidate of candidates) {
    try { await access(candidate, constants.X_OK); compiler = candidate; break } catch { /* Try the next installed compiler. */ }
  }
  if (!compiler) {
    if (configured) throw new Error('WECHAT_WXSS_COMPILER 指定的微信样式编译器不可执行。')
    console.log('NOTE 未找到微信原生样式编译器；已检查构建选择器，原生编译仍需在微信开发者工具完成。可用 WECHAT_WXSS_COMPILER 指定编译器。')
    return
  }

  const temporary = await mkdtemp(join(tmpdir(), 'xiami-wxss-'))
  try {
    const result = spawnSync(compiler, ['-o', join(temporary, 'compiled.js'), ...files], {
      cwd: build, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    })
    if (result.error) throw result.error
    const messages = `${result.stderr || ''}\n${result.stdout || ''}`.trim()
    if (result.status !== 0 || /\bERR:/.test(messages)) throw new Error(`微信原生 WXSS 编译失败：\n${messages}`)
    console.log(`PASS 微信原生样式编译：${files.length} 个 WXSS 文件`)
  } finally { await rm(temporary, { recursive: true, force: true }) }
}

main().catch((error) => { console.error(`FAIL ${error.message}`); process.exitCode = 1 })

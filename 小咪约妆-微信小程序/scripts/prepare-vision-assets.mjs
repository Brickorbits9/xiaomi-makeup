import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const visionVersion = '0.10.21'
export const visionRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../vendor/mediapipe')
const packageRoot = resolve(visionRoot, '../../apps/miniapp/node_modules/@mediapipe/tasks-vision')
export const visionAssetHashes = {
  'face_landmarker.task': '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  'wasm/vision_wasm_internal.js': '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb',
  'wasm/vision_wasm_internal.wasm': 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7',
  'wasm/vision_wasm_nosimd_internal.js': '927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f',
  'wasm/vision_wasm_nosimd_internal.wasm': '3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4',
}
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const bundleHash = '40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c'

function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex') }
async function verify(path, hash) {
  const bytes = await readFile(path)
  if (sha256(bytes) !== hash) throw new Error(`视觉资源校验失败：${path}。请恢复锁定版本资源，不能自动接受新的模型。`)
}

/** Local assets only at build/dev time. --download is an explicit recovery command. */
export async function prepareVisionAssets({ download = false } = {}) {
  const installed = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8'))
  if (installed.version !== visionVersion) throw new Error(`MediaPipe 必须使用已核验的 ${visionVersion}，实际 ${installed.version}`)
  await verify(resolve(packageRoot, 'vision_bundle.mjs'), bundleHash)
  await mkdir(resolve(visionRoot, 'wasm'), { recursive: true })
  for (const [relative, expectedHash] of Object.entries(visionAssetHashes)) {
    const destination = resolve(visionRoot, relative)
    if (relative.startsWith('wasm/')) {
      const source = resolve(packageRoot, relative)
      await verify(source, expectedHash)
      await copyFile(source, destination)
    } else if (download) {
      const response = await fetch(modelUrl, { signal: AbortSignal.timeout(120_000) })
      if (!response.ok) throw new Error(`模型下载失败：HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (sha256(bytes) !== expectedHash) throw new Error('下载的模型与已核验的 SHA-256 不一致，未写入项目。')
      await writeFile(destination, bytes)
    }
    try { await verify(destination, expectedHash) } catch (error) {
      if (error.code === 'ENOENT') throw new Error('缺少本地人脸模型。请运行 node scripts/prepare-vision-assets.mjs --download 后重试。')
      throw error
    }
  }
  const manifest = {
    package: '@mediapipe/tasks-vision', version: visionVersion, modelUrl,
    bundleSha256: bundleHash, assetsSha256: visionAssetHashes,
    distribution: 'H5 only; never copied to mp-weixin',
  }
  await writeFile(resolve(visionRoot, 'assets-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return visionRoot
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareVisionAssets({ download: process.argv.includes('--download') }).then(() => {
    console.log(`PASS MediaPipe ${visionVersion} 本地资源及 SHA-256 校验通过（仅 H5）`)
  }).catch((error) => { console.error(error.message); process.exitCode = 1 })
}

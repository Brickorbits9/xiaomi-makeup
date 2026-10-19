import { analyzeFaceLandmarks, measureFaceImageQuality, type FaceAnalysisResult, type FacePoint } from './face-analysis'

type NativeError = { errMsg?: string; errno?: number }
interface NativeImage { src: string; onload: (() => void) | null; onerror: (() => void) | null }
interface NativeCanvas {
  width: number; height: number
  createImage(): NativeImage
  getContext(type: '2d'): {
    clearRect(x: number, y: number, width: number, height: number): void
    drawImage(image: NativeImage, x: number, y: number, width: number, height: number): void
    getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray }
  }
}
interface FaceAnchor { points: FacePoint[]; confidence?: number | number[] }
interface NativeSession {
  start(callback: (error: number | null) => void): void
  on(event: 'updateAnchors', callback: (anchors: FaceAnchor[]) => void): void
  off?(event: 'updateAnchors', callback: (anchors: FaceAnchor[]) => void): void
  detectFace(options: { frameBuffer: ArrayBuffer; width: number; height: number; scoreThreshold: number; sourceType: number; modelMode: number }): void
  stop?(): void
  destroy(): void
}
interface NativeWx {
  getSystemInfoSync(): { platform?: string; SDKVersion?: string }
  chooseMedia(options: { count: number; mediaType: ['image']; sourceType: ['camera']; camera: 'front'; sizeType: ['compressed']; success: (result: { tempFiles: Array<{ tempFilePath: string }> }) => void; fail: (error: NativeError) => void }): void
  getImageInfo(options: { src: string; success: (result: { width: number; height: number; orientation?: string }) => void; fail: (error: NativeError) => void }): void
  createOffscreenCanvas(options: { type: '2d'; width: number; height: number }): NativeCanvas
  createVKSession(options: { track: { face: { mode: 2 } }; version: 'v1' }): NativeSession
  getFileSystemManager?(): { unlink(options: { filePath: string; success?: () => void; fail?: () => void }): void }
}

export interface FaceCaptureResult { imagePath: string; analysis: FaceAnalysisResult }
export interface FaceCaptureOptions { onCameraClosed?: () => void }
export class FaceCaptureError extends Error {
  constructor(public readonly code: 'unsupported' | 'cancelled' | 'permission' | 'timeout' | 'unavailable' | 'invalid-image', message: string) { super(message); this.name = 'FaceCaptureError' }
}

function nativeWx(): NativeWx | undefined {
  return (globalThis as typeof globalThis & { wx?: NativeWx }).wx
}
function versionAtLeast(actual: string | undefined, required: string): boolean {
  if (!actual) return false
  const a = actual.split('.').map(Number), b = required.split('.').map(Number)
  if (a.some(value => !Number.isFinite(value))) return false
  for (let index = 0; index < 3; index++) {
    if ((a[index] ?? 0) > (b[index] ?? 0)) return true
    if ((a[index] ?? 0) < (b[index] ?? 0)) return false
  }
  return true
}
export function getWechatFaceSupport(): { supported: boolean; message: string } {
  const wx = nativeWx()
  if (!wx || typeof wx.createVKSession !== 'function' || typeof wx.createOffscreenCanvas !== 'function' || typeof wx.chooseMedia !== 'function') return { supported: false, message: '当前环境暂不支持自拍分析，你可以手动选择面部特点。' }
  try {
    const system = wx.getSystemInfoSync()
    if (system.platform === 'devtools' || system.platform === 'windows' || system.platform === 'mac') return { supported: false, message: '自拍分析请在手机微信中体验；开发者工具可查看页面与手动方案。' }
    if (!versionAtLeast(system.SDKVersion, '2.25.0')) return { supported: false, message: '请更新微信后体验自拍分析，或先手动填写。' }
    return { supported: true, message: '自拍只在本机分析，照片不会发送给妆造助手。' }
  } catch { return { supported: false, message: '暂时无法确认设备能力，你可以手动填写。' } }
}

/**
 * Static-photo VisionKit adapter. No AR renderer, background camera or model download.
 * The user must explicitly consent before calling capture(). Flow follows the WeChat
 * official sample, with timeouts, single invocation, event cleanup and zeroed pixels.
 * https://github.com/wechat-miniprogram/miniprogram-demo/tree/master/miniprogram/packageAPI/pages/ar/photo-face-detect
 */
export function createWechatFaceCapture() {
  const ownedFiles = new Set<string>()
  const cancelTasks = new Set<() => void>()
  let session: NativeSession | undefined
  let pixels: Uint8ClampedArray | undefined
  let canvas: NativeCanvas | undefined
  let generation = 0
  let disposed = false
  let busy = false
  let cameraToken: number | undefined
  const assertActive = (token: number) => {
    if (disposed || token !== generation) throw new FaceCaptureError('cancelled', '已取消本次自拍分析。')
  }
  const deleteOwned = (path: string) => {
    if (!ownedFiles.delete(path)) return
    try { nativeWx()?.getFileSystemManager?.().unlink({ filePath: path, fail: () => {} }) } catch { /* Temporary files are also reclaimed by WeChat. */ }
  }
  const releaseVision = () => {
    const active = session; session = undefined
    try { active?.stop?.() } catch { /* Always attempt destroy even if stop fails. */ }
    try { active?.destroy() } catch { /* Already destroyed sessions need no further work. */ }
    pixels?.fill(0); pixels = undefined
    if (canvas) {
      try { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); canvas.width = 1; canvas.height = 1 } catch { /* Canvas has already been released. */ }
      canvas = undefined
    }
  }
  function cancellable<T>(run: (resolve: (value: T) => void, reject: (error: FaceCaptureError) => void) => void, timeout = 12000): Promise<T> {
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error?: FaceCaptureError, value?: T) => {
        if (settled) return
        settled = true; clearTimeout(timer); cancelTasks.delete(cancel)
        if (error) reject(error); else resolve(value as T)
      }
      const cancel = () => finish(new FaceCaptureError('cancelled', '已取消本次自拍分析。'))
      const timer = setTimeout(() => finish(new FaceCaptureError('timeout', '本次分析耗时较长，请稍后重试。')), timeout)
      cancelTasks.add(cancel)
      try { run(value => finish(undefined, value), error => finish(error)) }
      catch { finish(new FaceCaptureError('unavailable', '设备未能完成面部检测，请重试或手动填写。')) }
    })
  }
  async function analyzePhoto(imagePath: string, token: number): Promise<FaceAnalysisResult> {
    assertActive(token)
    const wx = nativeWx()
    if (!wx) throw new FaceCaptureError('unsupported', '请在手机微信中体验自拍分析。')
    try {
      const size = await cancellable<{ width: number; height: number; orientation?: string }>((resolve, reject) => wx.getImageInfo({ src: imagePath, success: resolve, fail: () => reject(new FaceCaptureError('invalid-image', '照片无法读取，请重新拍摄。')) }))
      assertActive(token)
      if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 64 || size.height < 64) throw new FaceCaptureError('invalid-image', '照片尺寸太小，请重新拍摄。')
      // Canvas decoders differ on EXIF rotation across Android versions. Refuse an
      // ambiguous rotated source instead of returning measurements of a turned face.
      if (size.orientation && !['up', 'up-mirrored'].includes(size.orientation)) throw new FaceCaptureError('invalid-image', '请竖直握持手机，正对镜头重新自拍。')
      const scale = Math.min(1, 960 / Math.max(size.width, size.height))
      const width = Math.max(1, Math.round(size.width * scale)), height = Math.max(1, Math.round(size.height * scale))
      canvas = wx.createOffscreenCanvas({ type: '2d', width, height })
      const image = canvas.createImage()
      try {
        await cancellable<void>((resolve, reject) => {
          image.onload = () => resolve()
          image.onerror = () => reject(new FaceCaptureError('invalid-image', '照片无法解码，请重新拍摄。'))
          image.src = imagePath
        })
      } finally { image.onload = null; image.onerror = null }
      assertActive(token)
      const context = canvas.getContext('2d')
      context.clearRect(0, 0, width, height); context.drawImage(image, 0, 0, width, height)
      pixels = context.getImageData(0, 0, width, height).data
      const quality = measureFaceImageQuality(pixels)
      session = wx.createVKSession({ track: { face: { mode: 2 } }, version: 'v1' })
      const currentSession = session
      const analysis = await cancellable<FaceAnalysisResult>((resolve, reject) => {
        const onAnchors = (anchors: FaceAnchor[]) => {
          try {
            assertActive(token)
            const anchor = anchors[0]
            const confidenceValues = Array.isArray(anchor?.confidence) ? anchor.confidence.filter(Number.isFinite) : []
            // A per-landmark array is aggregated conservatively; no undefined score is invented.
            const confidence = typeof anchor?.confidence === 'number' ? anchor.confidence : confidenceValues.length ? Math.min(...confidenceValues) : undefined
            resolve(analyzeFaceLandmarks({ provider: 'wechat-vk', landmarks: anchor?.points ?? [], width, height, faceCount: anchors.length, confidence, imageQuality: quality }))
          } catch { reject(new FaceCaptureError('cancelled', '已取消本次自拍分析。')) }
          finally { try { currentSession.off?.('updateAnchors', onAnchors) } catch { /* Destroy below removes all listeners. */ } }
        }
        currentSession.on('updateAnchors', onAnchors)
        currentSession.start(error => {
          if (disposed || token !== generation) return
          if (error) { reject(new FaceCaptureError('unavailable', '此设备暂时无法启用面部检测，你可以手动填写。')); return }
          try {
            const data = pixels
            if (!data) { reject(new FaceCaptureError('cancelled', '已取消本次自拍分析。')); return }
            currentSession.detectFace({ frameBuffer: data.buffer as ArrayBuffer, width, height, scoreThreshold: 0.5, sourceType: 1, modelMode: 1 })
          } catch { reject(new FaceCaptureError('unavailable', '面部检测未能完成，请重试或手动填写。')) }
        })
      }, 10000)
      assertActive(token)
      return analysis
    } finally { releaseVision() }
  }
  const begin = () => {
    if (disposed) throw new FaceCaptureError('cancelled', '页面已关闭，请重新进入后拍摄。')
    if (busy) throw new FaceCaptureError('unavailable', '正在分析，请稍等。')
    const support = getWechatFaceSupport()
    if (!support.supported) throw new FaceCaptureError('unsupported', support.message)
    busy = true; generation++
    for (const path of ownedFiles) deleteOwned(path)
    return generation
  }
  return {
    /** Only the native photo picker phase may temporarily hide the page. */
    isCameraPending(): boolean { return cameraToken !== undefined && !disposed },
    async capture(options: FaceCaptureOptions = {}): Promise<FaceCaptureResult> {
      const token = begin()
      cameraToken = token
      const closeCamera = () => {
        if (cameraToken !== token) return
        cameraToken = undefined
        if (!disposed) { try { options.onCameraClosed?.() } catch { /* UI cleanup cannot prevent photo cleanup. */ } }
      }
      try {
        const imagePath = await cancellable<string>((resolve, reject) => nativeWx()!.chooseMedia({
          count: 1, mediaType: ['image'], sourceType: ['camera'], camera: 'front', sizeType: ['compressed'],
          success: result => {
            closeCamera()
            const path = result.tempFiles[0]?.tempFilePath
            if (!path) { reject(new FaceCaptureError('invalid-image', '没有获取到照片，请重拍。')); return }
            ownedFiles.add(path)
            if (disposed || token !== generation) { deleteOwned(path); reject(new FaceCaptureError('cancelled', '已取消本次自拍分析。')); return }
            resolve(path)
          },
          fail: error => {
            closeCamera()
            const message = error.errMsg ?? ''
            if (error.errno === 112 || /scope is not declared|privacy api banned/i.test(message)) {
              reject(new FaceCaptureError('unavailable', '相机功能尚未完成平台隐私声明，请联系管理员，或手动填写。'))
            } else if (error.errno === 103 || error.errno === 104 || /privacy/i.test(message)) {
              reject(new FaceCaptureError('permission', '尚未同意微信隐私授权，你也可以手动填写。'))
            } else {
              reject(/cancel/i.test(message) ? new FaceCaptureError('cancelled', '已取消拍摄。') : /auth|deny|permission/i.test(message) ? new FaceCaptureError('permission', '请允许使用相机，或手动选择面部特点。') : new FaceCaptureError('unavailable', '相机暂时不可用，请重试或手动填写。'))
            }
          },
        }), 180000)
        assertActive(token)
        return { imagePath, analysis: await analyzePhoto(imagePath, token) }
      } catch (error) {
        for (const path of ownedFiles) deleteOwned(path)
        throw error
      } finally { if (cameraToken === token) cameraToken = undefined; busy = false; generation++ }
    },
    async analyze(imagePath: string): Promise<FaceAnalysisResult> {
      const token = begin()
      try { return await analyzePhoto(imagePath, token) } finally { busy = false; generation++ }
    },
    dispose(): void {
      disposed = true; cameraToken = undefined; generation++
      for (const cancel of cancelTasks) cancel()
      cancelTasks.clear(); releaseVision()
      for (const path of ownedFiles) deleteOwned(path)
    },
  }
}

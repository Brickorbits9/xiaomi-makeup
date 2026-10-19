import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { analyzeFaceLandmarks, measureFaceImageQuality, type FaceAnalysisResult } from './face-analysis'

let detector: FaceLandmarker | null = null
let pending: Promise<FaceLandmarker> | null = null
let generation = 0
let analyzing = false
const temporaryCanvases = new Set<HTMLCanvasElement>()

function assetRoot() {
  if (typeof document === 'undefined') throw new Error('请在支持摄像头的浏览器中打开。')
  return new URL('vision/', document.baseURI).href
}

async function loadDetector() {
  if (detector) return detector
  if (!pending) {
    const current = generation
    const token = { cancelled: false }
    let timer: ReturnType<typeof setTimeout> | undefined
    const initialization = (async () => {
      const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
      if (current !== generation || token.cancelled) throw new Error('识别已取消，请重新拍摄。')
      const root = assetRoot()
      const fileset = await FilesetResolver.forVisionTasks(`${root}wasm`)
      if (current !== generation || token.cancelled) throw new Error('识别已取消，请重新拍摄。')
      const created = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${root}face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'IMAGE', numFaces: 2,
        minFaceDetectionConfidence: 0.65,
        minFacePresenceConfidence: 0.65,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      })
      if (current !== generation || token.cancelled) {
        created.close()
        throw new Error('识别已取消，请重新拍摄。')
      }
      detector = created
      return created
    })()
    pending = Promise.race([
      initialization,
      new Promise<FaceLandmarker>((_, reject) => {
        timer = setTimeout(() => {
          token.cancelled = true
          reject(new Error('本地识别资源加载超时，请重试，也可手动选择特征。'))
        }, 20_000)
      }),
    ]).finally(() => { if (timer) clearTimeout(timer) }).catch((error) => {
      if (current === generation) pending = null
      throw error
    })
  }
  return pending
}

function imageQuality(canvas: HTMLCanvasElement, points: { x: number; y: number }[]) {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context || !points.length) return undefined
  const minX = Math.max(0, Math.floor(Math.min(...points.map((point) => point.x)) * canvas.width))
  const minY = Math.max(0, Math.floor(Math.min(...points.map((point) => point.y)) * canvas.height))
  const width = Math.min(canvas.width - minX, Math.ceil((Math.max(...points.map((point) => point.x)) * canvas.width) - minX))
  const height = Math.min(canvas.height - minY, Math.ceil((Math.max(...points.map((point) => point.y)) * canvas.height) - minY))
  if (width <= 0 || height <= 0) return undefined
  const pixels = context.getImageData(minX, minY, width, height).data
  return measureFaceImageQuality(pixels)
}

/** Analyze one selfie locally. No camera access, image serialization, upload or persistent storage. */
export async function analyzeH5Face(canvas: HTMLCanvasElement): Promise<FaceAnalysisResult> {
  if (analyzing) throw new Error('正在分析这张自拍，请稍候。')
  if (!canvas.width || !canvas.height) throw new Error('没有拍到清晰画面，请重新拍摄。')
  const current = generation
  analyzing = true
  const image = document.createElement('canvas')
  temporaryCanvases.add(image)
  const scale = Math.min(1, 640 / Math.max(canvas.width, canvas.height))
  image.width = Math.max(1, Math.round(canvas.width * scale))
  image.height = Math.max(1, Math.round(canvas.height * scale))
  try {
    const context = image.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('当前浏览器暂不支持本地自拍分析。')
    context.drawImage(canvas, 0, 0, image.width, image.height)
    // Let the page paint its loading state before this single synchronous IMAGE inference.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    if (current !== generation) throw new Error('识别已取消，请重新拍摄。')
    const instance = await loadDetector()
    if (current !== generation) throw new Error('识别已取消，请重新拍摄。')
    const result = instance.detect(image)
    const landmarks = result.faceLandmarks[0] ?? []
    return analyzeFaceLandmarks({
      provider: 'mediapipe', landmarks,
      width: image.width, height: image.height,
      coordinateSpace: 'normalized', faceCount: result.faceLandmarks.length,
      imageQuality: imageQuality(image, landmarks),
    })
  } catch (error) {
    if (current !== generation) throw new Error('识别已取消，请重新拍摄。')
    if (error instanceof Error && /没有拍到|不支持|正在分析|加载超时/.test(error.message)) throw error
    throw new Error('本地识别资源加载或分析失败，请重试，也可手动选择特征。')
  } finally {
    image.width = 0; image.height = 0
    temporaryCanvases.delete(image)
    if (current === generation) analyzing = false
  }
}

/** Close the model and invalidate late initialization after leaving/resetting the page. */
export function disposeH5Face() {
  generation++
  const active = detector
  detector = null
  pending = null
  analyzing = false
  for (const image of temporaryCanvases) { image.width = 0; image.height = 0 }
  temporaryCanvases.clear()
  try { active?.close() } catch { /* Cleanup remains complete if an upstream graph is already closed. */ }
}

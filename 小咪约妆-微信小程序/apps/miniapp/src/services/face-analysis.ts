import type { FaceFeatureSummary } from '@makeup-tool/contracts'

/** Coordinates only live in page memory. Never send these to the style agent. */
export interface FacePoint { x: number; y: number; z?: number }
export interface FaceImageQuality { brightness: number; contrast: number }
export interface FaceAnalysisInput {
  provider: 'wechat-vk' | 'mediapipe'
  landmarks: FacePoint[]
  width: number
  height: number
  coordinateSpace?: 'normalized' | 'pixel'
  faceCount?: number
  confidence?: number
  /** Degrees, only when the upstream provider explicitly documents that unit. */
  angles?: { yaw: number; pitch: number; roll: number }
  imageQuality?: FaceImageQuality
}
export interface FaceAnalysisQuality {
  ok: boolean
  code: 'ready' | 'no-face' | 'multiple-faces' | 'missing-points' | 'too-small' | 'cropped' | 'pose' | 'eyes-closed' | 'low-confidence' | 'lighting'
  message: string
  warnings: string[]
}
export interface FaceAnalysisResult {
  summary: FaceFeatureSummary
  quality: FaceAnalysisQuality
  /** Normalized image coordinates for an optional local overlay, cleared on leave. */
  landmarks: FacePoint[]
}

// WeChat's 106-point ordering is NOT InsightFace's 106-point ordering.
// Verified against the official diagram, not an unrelated model's index map:
// https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/visionkit/face.html
// https://res8.wxqcloud.qq.com.cn/wxdoc/7efd7508-c787-4f40-8049-ef5e57202d83.png
const WECHAT = {
  count: 106, cheeks: [0, 32], jaw: [8, 24], chin: 16, brows: [35, 40],
  leftEye: [52, 55, 72, 73], rightEye: [58, 61, 75, 76],
  nose: 46, noseWings: [82, 83], mouth: [84, 90, 87, 93, 98, 102],
} as const
// MediaPipe topology: google-ai-edge/mediapipe face_mesh_connections.py and
// tensorflow/tfjs-models face-landmarks-detection/src/constants.ts (Apache-2.0).
const MEDIAPIPE = {
  count: 468, cheeks: [234, 454], jaw: [172, 397], chin: 152, brows: [105, 334],
  leftEye: [33, 133, 159, 145], rightEye: [362, 263, 386, 374],
  nose: 2, noseWings: [98, 327], mouth: [61, 291, 0, 17, 13, 14],
} as const

export function emptyFaceSummary(source: FaceFeatureSummary['source'] = 'manual'): FaceFeatureSummary {
  return { version: 1, source, faceShape: 'unknown', confidence: 'low', eyeSpacing: 'unknown', eyeAspect: 'unknown', noseWidth: 'unknown', lipFullness: 'unknown' }
}

const distance = (a: FacePoint, b: FacePoint) => Math.hypot(a.x - b.x, a.y - b.y)
const midpoint = (a: FacePoint, b: FacePoint): FacePoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Broad styling references from visible geometry, not a validated face-shape classifier. */
export function analyzeFaceLandmarks(input: FaceAnalysisInput): FaceAnalysisResult {
  const summary = emptyFaceSummary(input.provider)
  const fail = (code: FaceAnalysisQuality['code'], message: string): FaceAnalysisResult => ({ summary, quality: { ok: false, code, message, warnings: [] }, landmarks: [] })
  if (input.faceCount === 0 || input.landmarks.length === 0) return fail('no-face', '没有找到清楚的人脸，请正对镜头重拍。')
  if ((input.faceCount ?? 1) !== 1) return fail('multiple-faces', '请只保留你自己一人入镜。')
  const map = input.provider === 'wechat-vk' ? WECHAT : MEDIAPIPE
  if (!Number.isFinite(input.width) || !Number.isFinite(input.height) || input.width < 1 || input.height < 1 || input.landmarks.length < map.count) return fail('missing-points', '面部信息不完整，请在明亮处重拍。')
  const normalized = input.landmarks.map(point => input.coordinateSpace === 'pixel'
    ? { x: point.x / input.width, y: point.y / input.height }
    : { x: point.x, y: point.y })
  if (normalized.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return fail('missing-points', '面部信息不完整，请重新拍摄。')
  if (input.confidence !== undefined && (!Number.isFinite(input.confidence) || input.confidence < 0.65)) return fail('low-confidence', '面部轮廓不够清楚，请移开遮挡并重拍。')
  const xs = normalized.map(point => point.x)
  const ys = normalized.map(point => point.y)
  if (Math.max(...xs) - Math.min(...xs) < 0.2 || Math.max(...ys) - Math.min(...ys) < 0.22) return fail('too-small', '请靠近一点，让面部位于画面中央。')
  if (normalized.some(point => point.x < 0.01 || point.x > 0.99 || point.y < 0.01 || point.y > 0.99)) return fail('cropped', '面部没有完整入镜，请稍微离镜头远一点。')
  const points = normalized.map(point => ({ x: point.x * input.width, y: point.y * input.height }))
  const at = (index: number): FacePoint => points[index]!
  const [lc, li, lu, ll] = map.leftEye.map(at) as [FacePoint, FacePoint, FacePoint, FacePoint]
  const [ri, rc, ru, rl] = map.rightEye.map(at) as [FacePoint, FacePoint, FacePoint, FacePoint]
  const leftCenter = midpoint(lc, li)
  const rightCenter = midpoint(ri, rc)
  const eyesCenter = midpoint(leftCenter, rightCenter)
  const interocular = distance(leftCenter, rightCenter)
  const leftWidth = distance(lc, li)
  const rightWidth = distance(ri, rc)
  const faceWidth = distance(at(map.cheeks[0]), at(map.cheeks[1]))
  if (faceWidth < 1 || interocular < 1 || leftWidth < 1 || rightWidth < 1) return fail('missing-points', '面部信息不完整，请重新拍摄。')
  const roll = Math.atan2(rightCenter.y - leftCenter.y, rightCenter.x - leftCenter.x)
  // Rotate around the eye line before comparing symmetry; pixel aspect ratio matters.
  const level = (point: FacePoint) => ({ x: (point.x - eyesCenter.x) * Math.cos(roll) + (point.y - eyesCenter.y) * Math.sin(roll), y: -(point.x - eyesCenter.x) * Math.sin(roll) + (point.y - eyesCenter.y) * Math.cos(roll) })
  const nose = level(at(map.nose))
  const chin = level(at(map.chin))
  const noseOffset = Math.abs(nose.x) / interocular
  const noseVertical = nose.y / chin.y
  const eyeAsymmetry = Math.min(leftWidth, rightWidth) / Math.max(leftWidth, rightWidth)
  const explicitPose = input.angles && Object.values(input.angles).some(value => !Number.isFinite(value) || Math.abs(value) > 18)
  if (Math.abs(roll) > 18 * Math.PI / 180 || noseOffset > 0.2 || eyeAsymmetry < 0.62 || noseVertical < 0.18 || noseVertical > 0.75 || explicitPose) return fail('pose', '请保持头部端正、正对镜头，平视后重拍。')
  const eyeAspect = (distance(lu, ll) / leftWidth + distance(ru, rl) / rightWidth) / 2
  if (eyeAspect < 0.085) return fail('eyes-closed', '请自然睁眼后重拍，避免眯眼或闭眼。')
  if (input.imageQuality && (input.imageQuality.brightness < 40 || input.imageQuality.brightness > 238 || input.imageQuality.contrast < 9)) return fail('lighting', '光线不够均匀，请在柔和自然光下重拍。')

  const brow = midpoint(at(map.brows[0]), at(map.brows[1]))
  const visibleLengthRatio = distance(brow, at(map.chin)) / faceWidth
  const jawRatio = distance(at(map.jaw[0]), at(map.jaw[1])) / faceWidth
  // No forehead/hairline landmark exists in WeChat's layout. Use the same visible
  // brow-to-chin convention on both providers; never invent a forehead measurement.
  summary.faceShape = visibleLengthRatio > 1.15 ? 'long'
    : jawRatio > 0.82 && visibleLengthRatio < 1.1 ? 'square'
      : visibleLengthRatio < 0.91 && jawRatio > 0.69 ? 'round' : 'oval'
  const spacing = distance(li, ri) / ((leftWidth + rightWidth) / 2)
  summary.eyeSpacing = spacing < 0.8 ? 'close' : spacing > 1.3 ? 'wide' : 'balanced'
  summary.eyeAspect = eyeAspect < 0.23 ? 'narrow' : eyeAspect > 0.34 ? 'round' : 'balanced'
  const noseWidthRatio = distance(at(map.noseWings[0]), at(map.noseWings[1])) / faceWidth
  summary.noseWidth = noseWidthRatio < 0.16 ? 'narrow' : noseWidthRatio > 0.24 ? 'wide' : 'balanced'
  const [ml, mr, mt, mb, miTop, miBottom] = map.mouth.map(at) as [FacePoint, FacePoint, FacePoint, FacePoint, FacePoint, FacePoint]
  const mouthWidth = distance(ml, mr)
  const mouthGap = distance(miTop, miBottom) / mouthWidth
  const lipRatio = Math.max(0, distance(mt, mb) - distance(miTop, miBottom)) / mouthWidth
  summary.lipFullness = mouthGap > 0.16 || mouthWidth < 1 ? 'unknown' : lipRatio < 0.16 ? 'thin' : lipRatio > 0.28 ? 'full' : 'balanced'
  const warnings = ['轮廓是可见比例的参考倾向，未测量发际线；你可以手动调整。', '肤质与真实肤色无法仅凭自拍确定，请按自己的感受补充。']
  if (summary.lipFullness === 'unknown') warnings.push('嘴唇张开或表情会影响唇形，本次暂不判断。')
  // These are heuristic bins, with no calibrated probabilities or clinical validation.
  // Boundary cases get lower stability rather than a misleading percentage.
  const nearBoundary = Math.min(Math.abs(visibleLengthRatio - 1.15), Math.abs(visibleLengthRatio - 0.91), Math.abs(jawRatio - 0.82)) < 0.035
  summary.confidence = nearBoundary || input.confidence === undefined ? 'low' : 'medium'
  return { summary, quality: { ok: true, code: 'ready', message: '已提取可见面部比例，确认后继续。', warnings }, landmarks: normalized }
}

/** Exposure reference only: this never classifies skin tone or skin health. */
export function measureFaceImageQuality(data: Uint8ClampedArray | Uint8Array): FaceImageQuality {
  let count = 0, sum = 0, squares = 0
  const pixelCount = Math.floor(data.length / 4)
  const samples = Math.min(pixelCount, 4096)
  for (let sample = 0; sample < samples; sample++) {
    const index = Math.floor(sample * pixelCount / samples) * 4
    if (data[index + 3]! < 128) continue
    const value = 0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!
    count++; sum += value; squares += value * value
  }
  if (!count) return { brightness: 0, contrast: 0 }
  const brightness = sum / count
  return { brightness, contrast: Math.sqrt(Math.max(0, squares / count - brightness * brightness)) }
}

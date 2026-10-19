import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeFaceLandmarks, emptyFaceSummary, measureFaceImageQuality, type FacePoint } from './face-analysis'
import { createWechatFaceCapture, getWechatFaceSupport } from './face-vision'

function vkFace(): FacePoint[] {
  const points = Array.from({ length: 106 }, () => ({ x: 0.5, y: 0.5 }))
  const set = (index: number, x: number, y: number) => { points[index] = { x, y } }
  set(0, .2, .45); set(32, .8, .45); set(16, .5, .88)
  set(8, .27, .72); set(24, .73, .72); set(35, .36, .25); set(40, .64, .25)
  set(52, .3, .4); set(55, .43, .4); set(72, .365, .38); set(73, .365, .42)
  set(58, .57, .4); set(61, .7, .4); set(75, .635, .38); set(76, .635, .42)
  set(46, .5, .59); set(82, .44, .58); set(83, .56, .58)
  set(84, .4, .72); set(90, .6, .72); set(87, .5, .70); set(93, .5, .75)
  set(98, .5, .722); set(102, .5, .728)
  return points
}
const input = (points = vkFace()) => ({ provider: 'wechat-vk' as const, landmarks: points, width: 800, height: 800, confidence: .92 })
const originalWx = (globalThis as { wx?: unknown }).wx
afterEach(() => { (globalThis as { wx?: unknown }).wx = originalWx; vi.useRealTimers() })

describe('face geometry styling references', () => {
  it('produces coarse, neutral references with no image, identity, skin or coordinates in the summary', () => {
    const result = analyzeFaceLandmarks(input())
    expect(result.quality.ok).toBe(true)
    expect(result.summary).toEqual({ version: 1, source: 'wechat-vk', faceShape: 'oval', confidence: 'medium', eyeSpacing: 'balanced', eyeAspect: 'balanced', noseWidth: 'balanced', lipFullness: 'balanced' })
    expect(result.quality.warnings.join(' ')).toContain('未测量发际线')
    expect(Object.keys(result.summary)).toEqual(Object.keys(emptyFaceSummary()))
  })
  it('preserves pixel geometry on non-square images and pixel input', () => {
    const normalized = vkFace().map(point => ({ x: point.x, y: point.y / 1.5 }))
    const a = analyzeFaceLandmarks({ ...input(normalized), height: 1200 })
    const b = analyzeFaceLandmarks({ ...input(normalized.map(point => ({ x: point.x * 800, y: point.y * 1200 }))), coordinateSpace: 'pixel', height: 1200 })
    expect(a.summary).toEqual(b.summary)
    expect(a.summary.faceShape).toBe('oval')
  })
  it('supports MediaPipe topology without reusing WeChat landmark indices', () => {
    const points = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }))
    const vk = vkFace()
    const pairs = [[234, 0], [454, 32], [172, 8], [397, 24], [152, 16], [105, 35], [334, 40], [33, 52], [133, 55], [159, 72], [145, 73], [362, 58], [263, 61], [386, 75], [374, 76], [2, 46], [98, 82], [327, 83], [61, 84], [291, 90], [0, 87], [17, 93], [13, 98], [14, 102]]
    for (const [mp, source] of pairs) points[mp!] = { ...vk[source!]! }
    const result = analyzeFaceLandmarks({ ...input(points), provider: 'mediapipe' })
    expect(result.quality.ok).toBe(true)
    expect(result.summary).toEqual({ ...analyzeFaceLandmarks(input()).summary, source: 'mediapipe' })
  })
  it('retains references for a slight head tilt and rejects a large tilt', () => {
    const rotate = (degrees: number) => vkFace().map(point => {
      const angle = degrees * Math.PI / 180, x = point.x - .5, y = point.y - .5
      return { x: .5 + x * Math.cos(angle) - y * Math.sin(angle), y: .5 + x * Math.sin(angle) + y * Math.cos(angle) }
    })
    expect(analyzeFaceLandmarks(input(rotate(10))).summary).toEqual(analyzeFaceLandmarks(input()).summary)
    expect(analyzeFaceLandmarks(input(rotate(25))).quality.code).toBe('pose')
  })
  it.each([
    ['no-face', () => ({ ...input(), faceCount: 0 })],
    ['multiple-faces', () => ({ ...input(), faceCount: 2 })],
    ['missing-points', () => ({ ...input(), landmarks: vkFace().slice(0, 50) })],
    ['missing-points', () => ({ ...input(), width: Number.NaN })],
    ['low-confidence', () => ({ ...input(), confidence: .4 })],
    ['too-small', () => input(vkFace().map(point => ({ x: .5 + (point.x - .5) * .2, y: .5 + (point.y - .5) * .2 })))],
    ['cropped', () => { const p = vkFace(); p[0] = { x: 0, y: .4 }; return input(p) }],
    ['pose', () => ({ ...input(), angles: { yaw: 25, pitch: 0, roll: 0 } })],
    ['pose', () => { const p = vkFace(); p[46] = { x: .65, y: .59 }; return input(p) }],
    ['eyes-closed', () => { const p = vkFace(); p[72] = p[73] = { x: .365, y: .4 }; p[75] = p[76] = { x: .635, y: .4 }; return input(p) }],
    ['lighting', () => ({ ...input(), imageQuality: { brightness: 15, contrast: 20 } })],
  ] as const)('rejects unsuitable capture: %s', (code, create) => {
    const result = analyzeFaceLandmarks(create())
    expect(result.quality.code).toBe(code)
    expect(result.quality.ok).toBe(false)
    expect(result.summary.faceShape).toBe('unknown')
    expect(result.landmarks).toEqual([])
  })
  it('does not call an open mouth thin or full', () => {
    const points = vkFace(); points[102] = { x: .5, y: .77 }
    const result = analyzeFaceLandmarks(input(points))
    expect(result.quality.ok).toBe(true)
    expect(result.summary.lipFullness).toBe('unknown')
  })
  it('uses low stability when upstream confidence is unavailable, never fabricated percentages', () => {
    const { confidence: _, ...withoutScore } = input()
    expect(analyzeFaceLandmarks(withoutScore).summary.confidence).toBe('low')
  })
  it('estimates exposure only and excludes transparent pixels', () => {
    expect(measureFaceImageQuality(new Uint8ClampedArray([100, 100, 100, 255, 200, 200, 200, 255, 0, 0, 0, 0]))).toEqual({ brightness: 150, contrast: 50 })
  })
})

function installWx(options: { neverDetect?: boolean; platform?: string; sdk?: string; captureError?: string } = {}) {
  let update: ((anchors: unknown[]) => void) | undefined
  const pixels = new Uint8ClampedArray(800 * 800 * 4)
  for (let index = 0; index < pixels.length; index += 4) { const value = index % 16 === 0 ? 90 : 160; pixels[index] = pixels[index + 1] = pixels[index + 2] = value; pixels[index + 3] = 255 }
  const destroy = vi.fn(), unlink = vi.fn(), detectFace = vi.fn(() => { if (!options.neverDetect) update?.([{ points: vkFace(), confidence: Array.from({ length: 106 }, () => .9) }]) })
  const wx = {
    getSystemInfoSync: () => ({ platform: options.platform ?? 'ios', SDKVersion: options.sdk ?? '3.17.0' }),
    chooseMedia: vi.fn((value: { success: (result: unknown) => void; fail: (error: unknown) => void }) => options.captureError ? value.fail({ errMsg: options.captureError }) : value.success({ tempFiles: [{ tempFilePath: 'wxfile://selfie-test.jpg' }] })),
    getImageInfo: (value: { success: (result: unknown) => void }) => value.success({ width: 800, height: 800, orientation: 'up' }),
    createOffscreenCanvas: () => ({ width: 800, height: 800, createImage: () => { const image = { onload: null as (() => void) | null, onerror: null, set src(_value: string) { queueMicrotask(() => image.onload?.()) } }; return image }, getContext: () => ({ clearRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: pixels }) }) }),
    createVKSession: vi.fn(() => ({ on: (_event: string, handler: (anchors: unknown[]) => void) => { update = handler }, off: vi.fn(), start: (callback: (error: null) => void) => callback(null), detectFace, destroy })),
    getFileSystemManager: () => ({ unlink }),
  }
  ;(globalThis as { wx?: unknown }).wx = wx
  return { wx, pixels, destroy, unlink, detectFace }
}

describe('WeChat static selfie lifecycle', () => {
  it('requests only an explicit front-camera photo, detects once, destroys and zeroes pixels', async () => {
    const fake = installWx()
    const controller = createWechatFaceCapture()
    const result = await controller.capture()
    expect(result.analysis.quality.ok).toBe(true)
    expect(fake.wx.chooseMedia.mock.calls[0]?.[0]).toMatchObject({ count: 1, sourceType: ['camera'], camera: 'front' })
    expect(fake.detectFace).toHaveBeenCalledOnce()
    expect(fake.destroy).toHaveBeenCalledOnce()
    expect(fake.pixels.every(value => value === 0)).toBe(true)
    expect(fake.unlink).not.toHaveBeenCalled()
    controller.dispose()
    expect(fake.unlink).toHaveBeenCalledWith(expect.objectContaining({ filePath: 'wxfile://selfie-test.jpg' }))
  })
  it('times out and destroys a silent detector', async () => {
    vi.useFakeTimers()
    const fake = installWx({ neverDetect: true })
    const controller = createWechatFaceCapture()
    const task = controller.capture()
    const assertion = expect(task).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(10001)
    await assertion
    expect(fake.destroy).toHaveBeenCalledOnce()
    expect(fake.pixels.every(value => value === 0)).toBe(true)
    expect(fake.unlink).toHaveBeenCalledOnce()
    controller.dispose()
  })
  it('cancels a pending detection and cleans owned files on dispose', async () => {
    const fake = installWx({ neverDetect: true })
    const controller = createWechatFaceCapture()
    const task = controller.capture()
    const assertion = expect(task).rejects.toMatchObject({ code: 'cancelled' })
    for (let index = 0; index < 8; index++) await Promise.resolve()
    controller.dispose()
    await assertion
    expect(fake.destroy).toHaveBeenCalledOnce()
    expect(fake.unlink).toHaveBeenCalledOnce()
  })
  it('reports simulator/old SDK unsupported and never opens the camera', async () => {
    const fake = installWx({ platform: 'devtools' })
    expect(getWechatFaceSupport().supported).toBe(false)
    await expect(createWechatFaceCapture().capture()).rejects.toMatchObject({ code: 'unsupported' })
    expect(fake.wx.chooseMedia).not.toHaveBeenCalled()
    installWx({ sdk: '2.24.9' })
    expect(getWechatFaceSupport().supported).toBe(false)
  })
  it('deletes a selfie returned after the page has already been disposed', async () => {
    const fake = installWx()
    let callback: ((result: { tempFiles: Array<{ tempFilePath: string }> }) => void) | undefined
    fake.wx.chooseMedia.mockImplementation(value => { callback = value.success })
    const controller = createWechatFaceCapture()
    const task = controller.capture()
    const assertion = expect(task).rejects.toMatchObject({ code: 'cancelled' })
    controller.dispose()
    await assertion
    callback?.({ tempFiles: [{ tempFilePath: 'wxfile://late-selfie.jpg' }] })
    expect(fake.unlink).toHaveBeenCalledWith(expect.objectContaining({ filePath: 'wxfile://late-selfie.jpg' }))
    expect(fake.wx.createVKSession).not.toHaveBeenCalled()
  })
  it('distinguishes native camera pending from analysis pending for page-hide cleanup', async () => {
    const fake = installWx({ neverDetect: true })
    let callback: ((result: { tempFiles: Array<{ tempFilePath: string }> }) => void) | undefined
    fake.wx.chooseMedia.mockImplementation(value => { callback = value.success })
    const controller = createWechatFaceCapture()
    const closed = vi.fn()
    const task = controller.capture({ onCameraClosed: closed })
    const assertion = expect(task).rejects.toMatchObject({ code: 'cancelled' })
    expect(controller.isCameraPending()).toBe(true)
    callback?.({ tempFiles: [{ tempFilePath: 'wxfile://camera-phase.jpg' }] })
    expect(controller.isCameraPending()).toBe(false)
    expect(closed).toHaveBeenCalledOnce()
    controller.dispose()
    await assertion
    expect(fake.unlink).toHaveBeenCalledOnce()
  })
  it('distinguishes permission denial from user cancellation', async () => {
    installWx({ captureError: 'chooseMedia:fail auth deny' })
    await expect(createWechatFaceCapture().capture()).rejects.toMatchObject({ code: 'permission' })
    installWx({ captureError: 'chooseMedia:fail cancel' })
    await expect(createWechatFaceCapture().capture()).rejects.toMatchObject({ code: 'cancelled' })
  })
  it('explains platform privacy denial and an undeclared privacy scope', async () => {
    installWx({ captureError: 'chooseMedia:fail privacy authorization denied' })
    await expect(createWechatFaceCapture().capture()).rejects.toMatchObject({ code: 'permission', message: expect.stringContaining('微信隐私授权') })
    installWx({ captureError: 'chooseMedia:fail api scope is not declared in the privacy agreement' })
    await expect(createWechatFaceCapture().capture()).rejects.toMatchObject({ code: 'unavailable', message: expect.stringContaining('平台隐私声明') })
  })
})

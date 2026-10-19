import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeH5Face, disposeH5Face } from './face-vision-h5'

const upstream = vi.hoisted(() => ({ create: vi.fn(), fileset: vi.fn() }))
vi.mock('@mediapipe/tasks-vision', () => ({
  FaceLandmarker: { createFromOptions: upstream.create },
  FilesetResolver: { forVisionTasks: upstream.fileset },
}))

function fakeCanvas(width = 640, height = 480): HTMLCanvasElement {
  return { width, height, getContext: () => ({ drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([80, 80, 80, 255, 180, 180, 180, 255]) }) }) } as unknown as HTMLCanvasElement
}
function fakeDetector() { return { close: vi.fn(), detect: vi.fn(() => ({ faceLandmarks: [] })) } }

describe('H5 local face adapter lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    upstream.create.mockReset(); upstream.fileset.mockReset()
    upstream.fileset.mockResolvedValue({})
    vi.stubGlobal('document', { baseURI: 'https://xiami.example/app/', createElement: () => fakeCanvas() })
  })
  afterEach(() => { disposeH5Face(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('loads only same-origin versioned assets and returns a no-face state instead of invented features', async () => {
    const model = fakeDetector()
    upstream.create.mockResolvedValue(model)
    const task = analyzeH5Face(fakeCanvas(1280, 960))
    await vi.advanceTimersByTimeAsync(1)
    const result = await task
    expect(result.quality.code).toBe('no-face')
    expect(result.summary.faceShape).toBe('unknown')
    expect(upstream.fileset).toHaveBeenCalledWith('https://xiami.example/app/vision/wasm')
    expect(upstream.create.mock.calls[0]?.[1]).toMatchObject({
      baseOptions: { modelAssetPath: 'https://xiami.example/app/vision/face_landmarker.task', delegate: 'CPU' },
      numFaces: 2, outputFaceBlendshapes: false,
    })
  })

  it('times out initialization, retries, and closes only the old late model', async () => {
    let finishOld!: (model: ReturnType<typeof fakeDetector>) => void
    upstream.create.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve }))
    const first = analyzeH5Face(fakeCanvas()).catch((error: Error) => error.message)
    await vi.advanceTimersByTimeAsync(1)
    await vi.waitFor(() => expect(upstream.create).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(20_001)
    expect(await first).toContain('加载超时')
    const replacement = fakeDetector()
    upstream.create.mockResolvedValueOnce(replacement)
    const retry = analyzeH5Face(fakeCanvas())
    await vi.advanceTimersByTimeAsync(1)
    expect((await retry).quality.code).toBe('no-face')
    const old = fakeDetector()
    finishOld(old)
    await vi.waitFor(() => expect(old.close).toHaveBeenCalledOnce())
    expect(replacement.close).not.toHaveBeenCalled()
  })

  it('discards a model that finishes after leaving the page without poisoning the next visit', async () => {
    let finish!: (model: ReturnType<typeof fakeDetector>) => void
    upstream.create.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const first = analyzeH5Face(fakeCanvas()).catch((error: Error) => error.message)
    await vi.advanceTimersByTimeAsync(1)
    await vi.waitFor(() => expect(upstream.create).toHaveBeenCalledOnce())
    disposeH5Face()
    const old = fakeDetector()
    finish(old)
    expect(await first).toContain('已取消')
    expect(old.close).toHaveBeenCalledOnce()
    const replacement = fakeDetector()
    upstream.create.mockResolvedValueOnce(replacement)
    const next = analyzeH5Face(fakeCanvas())
    await vi.advanceTimersByTimeAsync(1)
    expect((await next).quality.code).toBe('no-face')
    expect(replacement.detect).toHaveBeenCalledOnce()
  })

  it('rejects overlapping analyses and does not create a second detector', async () => {
    upstream.create.mockResolvedValue(fakeDetector())
    const first = analyzeH5Face(fakeCanvas())
    await expect(analyzeH5Face(fakeCanvas())).rejects.toThrow('正在分析')
    await vi.advanceTimersByTimeAsync(1)
    await first
    expect(upstream.create).toHaveBeenCalledOnce()
  })

  it('does not start loading assets if the user leaves before the loading state is painted', async () => {
    const first = analyzeH5Face(fakeCanvas()).catch((error: Error) => error.message)
    disposeH5Face()
    await vi.advanceTimersByTimeAsync(1)
    expect(await first).toContain('已取消')
    expect(upstream.fileset).not.toHaveBeenCalled()
    expect(upstream.create).not.toHaveBeenCalled()
  })
})

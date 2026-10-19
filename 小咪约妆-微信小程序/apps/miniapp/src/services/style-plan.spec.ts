import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StyleAgentRequest } from '@makeup-tool/contracts'
const request = vi.fn()
const setStorageSync = vi.fn()
const input: StyleAgentRequest = {
  features: { version: 1, source: 'mediapipe', confidence: 'low', faceShape: 'oval', eyeSpacing: 'balanced', eyeAspect: 'balanced', noseWidth: 'unknown', lipFullness: 'unknown' },
  preference: '清透自然，不要复古红唇', skinSelfReport: 'dry', scene: '毕业照', useAi: false,
}
beforeEach(() => {
  vi.resetModules(); request.mockReset(); setStorageSync.mockReset()
  vi.stubEnv('VITE_DATA_MODE', 'demo'); vi.stubEnv('VITE_ASSISTANT_API_BASE_URL', 'http://localhost:3001/api')
  vi.stubGlobal('uni', { request, setStorageSync })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('自拍建议客户端数据边界', () => {
  it('默认本地规则，既不发网络请求也不保存面部资料', async () => {
    const api = await import('./api')
    const result = await api.generateStylePlan(input)
    expect(result.source).toBe('rules')
    expect(result.recommendations[0]?.styleId).toBe('natural')
    expect(request).not.toHaveBeenCalled(); expect(setStorageSync).not.toHaveBeenCalled()
  })
  it('AI需要本次摘要授权，未授权拒绝且不请求', async () => {
    const api = await import('./api')
    await expect(api.generateStylePlan({ ...input, useAi: true })).rejects.toThrow('同意')
    expect(request).not.toHaveBeenCalled()
  })
  it('自拍与点位无法混入请求，严格拒绝额外字段', async () => {
    const api = await import('./api')
    for (const media of [{ photo: 'data:image/jpeg;base64,x' }, { landmarks: [{ x: .1, y: .1 }] }]) {
      await expect(api.generateStylePlan({ ...input, ...media } as StyleAgentRequest)).rejects.toThrow('不能上传')
    }
    expect(request).not.toHaveBeenCalled()
  })
  it('AI失败清楚回退；实际网络包不包含自拍、点位、会话或登录令牌', async () => {
    const api = await import('./api')
    request.mockRejectedValueOnce(new Error('offline'))
    const result = await api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1' })
    expect(result.source).toBe('rules'); expect(result.notice).toContain('AI 暂未完成')
    const options = request.mock.calls[0]![0]
    expect(options.url).toBe('http://localhost:3001/api/assistant/style')
    expect(Object.keys(options.data).sort()).toEqual(['consentVersion', 'features', 'preference', 'scene', 'skinSelfReport', 'useAi'])
    expect(options.header).toEqual({ 'Content-Type': 'application/json' })
    expect(setStorageSync).not.toHaveBeenCalled()
  })
  it('不合规AI结果不能显示为AI成功，已校验目录metadata由本地重建', async () => {
    const api = await import('./api')
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { source: 'ai', recommendations: [{ styleId: 'pay-now', reason: '奇怪结果' }] } } })
    const result = await api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1' })
    expect(result.source).toBe('rules'); expect(result.recommendations.every((item) => item.styleId !== ('pay-now' as string))).toBe(true)
  })
  it('云端沿用assistant域，发送白名单摘要，保留原parse端点', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'local-test')
    const callFunction = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api')
    const result = await api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1' })
    expect(callFunction).toHaveBeenCalledWith({ name: 'assistant', data: { action: 'style', payload: { ...input, useAi: true, consentVersion: 'style-summary-v1' } } })
    expect(result.source).toBe('rules'); expect(request).not.toHaveBeenCalled()
  })
})

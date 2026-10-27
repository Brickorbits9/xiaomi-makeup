import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StyleAgentRequest } from '@makeup-tool/contracts'
import { getLegalDocument } from '@makeup-tool/validation'

const request = vi.fn()
const storage = new Map<string, unknown>()
const input: StyleAgentRequest = {
  features: { version: 1, source: 'mediapipe', confidence: 'low', faceShape: 'oval', eyeSpacing: 'balanced', eyeAspect: 'balanced', noseWidth: 'unknown', lipFullness: 'unknown' },
  preference: '清透自然，不要复古红唇', skinSelfReport: 'dry', scene: '毕业照', useAi: false,
}

async function prepareReceipt()
{
  const legal = await import('./legalConsent')
  const document = getLegalDocument('STYLE_AI_SUMMARY')
  legal.configureLegalAccount(() => ({ id: 'account-a', status: 'ACTIVE' }))
  legal.rememberLegalConsent({ id: 'receipt-style', scene: document.scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: 'a'.repeat(64), accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat', subjectId: 'account-a', subjectType: 'account', acceptedAt: new Date().toISOString(), recordMode: 'server', operatorName: '测试运营主体', contact: 'test@example.invalid', aiProviderName: 'DeepSeek', aiProviderContact: 'provider@example.invalid', aiDataRegion: 'CN' })
}

beforeEach(() =>
{
  vi.resetModules()
  request.mockReset()
  storage.clear()
  vi.stubEnv('VITE_DATA_MODE', 'api')
  vi.stubGlobal('uni', { request, getStorageSync: (key: string) => storage.get(key) || '', setStorageSync: (key: string, value: unknown) => storage.set(key, value), removeStorageSync: (key: string) => storage.delete(key) })
})
afterEach(() =>
{
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('自拍建议客户端数据边界', () =>
{
  it('默认本地规则，不发网络请求、不保存面部资料', async () =>
  {
    const api = await import('./api')
    const result = await api.generateStylePlan(input)
    expect(result.source).toBe('rules')
    expect(result.recommendations[0]?.styleId).toBe('natural')
    expect(request).not.toHaveBeenCalled()
    expect(storage.size).toBe(0)
  })
  it('只传旧版本文字不是授权凭证，不发起AI请求', async () =>
  {
    const api = await import('./api')
    await expect(api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1' })).rejects.toThrow()
    expect(request).not.toHaveBeenCalled()
  })
  it('自拍与点位不能混入请求', async () =>
  {
    const api = await import('./api')
    for (const media of [{ photo: 'data:image/jpeg;base64,x' }, { landmarks: [{ x: .1, y: .1 }] }]) await expect(api.generateStylePlan({ ...input, ...media } as StyleAgentRequest)).rejects.toThrow('不能上传')
    expect(request).not.toHaveBeenCalled()
  })
  it('主API携带业务凭证，摘要只含白名单字段；失败回本地建议', async () =>
  {
    await prepareReceipt()
    storage.set('makeup-tool-api-token', 'business-token')
    request.mockRejectedValueOnce(new Error('offline'))
    const api = await import('./api')
    const result = await api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1', consentReceiptId: 'receipt-style' })
    expect(result.source).toBe('rules')
    expect(result.notice).toContain('AI 暂未完成')
    const options = request.mock.calls[0]![0]
    expect(options.url).toBe('http://localhost:3000/api/assistant/style')
    expect(Object.keys(options.data).sort()).toEqual(['consentReceiptId', 'consentVersion', 'features', 'preference', 'scene', 'skinSelfReport', 'useAi'])
    expect(options.header).toEqual({ Authorization: 'Bearer business-token' })
  })
  it('本机演示禁止通过独立网关发送摘要', async () =>
  {
    vi.stubEnv('VITE_DATA_MODE', 'demo')
    await prepareReceipt()
    const api = await import('./api')
    await expect(api.generateStylePlan({ ...input, useAi: true, consentVersion: 'style-summary-v1', consentReceiptId: 'receipt-style' })).rejects.toThrow('本机演示')
    expect(request).not.toHaveBeenCalled()
  })
  it('云端发送用途凭证与摘要，不合规结果回退', async () =>
  {
    vi.stubEnv('VITE_DATA_MODE', 'cloud')
    vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'local-test')
    const callFunction = vi.fn().mockResolvedValue({ result: { ok: true, data: { source: 'ai', recommendations: [{ styleId: 'pay-now', reason: '奇怪结果' }] } } })
    vi.stubGlobal('wx', { cloud: { callFunction } })
    await prepareReceipt()
    const api = await import('./api')
    const payload = { ...input, useAi: true, consentVersion: 'style-summary-v1' as const, consentReceiptId: 'receipt-style' }
    const result = await api.generateStylePlan(payload)
    expect(callFunction).toHaveBeenCalledWith({ name: 'assistant', data: { action: 'style', payload } })
    expect(result.source).toBe('rules')
    expect(request).not.toHaveBeenCalled()
  })
})

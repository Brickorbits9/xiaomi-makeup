import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorCode, type StyleAgentRequest } from '@makeup-tool/contracts'

const quota = vi.hoisted(() => ({ reserve: vi.fn(async () => {}), consent: vi.fn(async () => ({})) }))
vi.mock('../../shared/legalConsent', () => ({ useLegalConsent: quota.consent, legalServiceStatus: () => ({ aiReady: true }) }))
vi.mock('../../shared/runtime', async original => ({ ...await original<typeof import('../../shared/runtime')>(), currentUser: async () => ({ id: 'test-account' }) }))
vi.mock('../../shared/assistantUsage', () => ({ reserveAssistantUsage: quota.reserve }))
vi.mock('wx-server-sdk', () => ({ default: { DYNAMIC_CURRENT_ENV: 'test', init: vi.fn(), database: () => ({}), getWXContext: () => ({ OPENID: 'test-visitor' }) } }))
import { AppError } from '../../shared/runtime'
import { main } from './index'

const request: StyleAgentRequest = { features: { version: 1, source: 'wechat-vk', faceShape: 'oval', confidence: 'medium', eyeSpacing: 'balanced', eyeAspect: 'balanced', noseWidth: 'balanced', lipFullness: 'balanced' }, preference: '自然清透', useAi: true, consentVersion: 'style-summary-v1', consentReceiptId: 'test-server-receipt' }
const content = { interpretation: '偏好清透自然。', recommendations: ['natural', 'rose', 'photogenic'].map((styleId) => ({ styleId, reason: '让色彩与喜欢的妆感呼应。', tips: ['底妆少量薄涂。'] })) }
const call = (payload: unknown, action = 'style') => main({ action, payload }, { requestId: 'test-style-request' })

beforeEach(() => {
  quota.reserve.mockReset().mockResolvedValue(undefined)
  quota.consent.mockReset().mockResolvedValue({})
  vi.stubEnv('AI_API_BASE_URL', 'https://api.deepseek.com')
  vi.stubEnv('DEEPSEEK_API_KEY', 'test-secret')
  vi.stubEnv('AI_MODEL', 'deepseek-flash')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('Cloud assistant style action', () => {
  it('明确授权且配置有效时先预留额度，再生成建议', async () => {
    const transport = vi.fn(async () => {
      expect(quota.reserve).toHaveBeenCalledTimes(1)
      expect(quota.consent).toHaveBeenCalledWith('test-server-receipt', 'STYLE_AI_SUMMARY', 'test-account')
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 })
    })
    vi.stubGlobal('fetch', transport)
    const result = await call(request)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).toMatchObject({ source: 'ai', recommendations: [{ styleId: 'natural' }, { styleId: 'rose' }, { styleId: 'photogenic' }] })
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('本地模式、无密钥或全部方向被排除时，不预留额度，不调用外部服务', async () => {
    const transport = vi.fn(); vi.stubGlobal('fetch', transport)
    expect((await call({ ...request, useAi: false })).ok).toBe(true)
    expect((await call({ ...request, preference: '不要日常妆；不要约会妆；不要写真妆；不要新娘妆；不要舞台妆' })).ok).toBe(true)
    vi.stubEnv('DEEPSEEK_API_KEY', '')
    expect((await call(request)).ok).toBe(true)
    expect(quota.reserve).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it('图片与未授权请求在预留额度、访问 provider 前被拒绝', async () => {
    const transport = vi.fn(); vi.stubGlobal('fetch', transport)
    for (const invalid of [{ ...request, photo: 'data:image/jpeg;base64,abc' }, { ...request, features: { ...request.features, landmarks: [[1, 2]] } }, { ...request, consentReceiptId: undefined }]) {
      const result = await call(invalid)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR)
    }
    expect(quota.reserve).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it('额度用完时拒绝外部调用，已有需求 parse 操作继续可用', async () => {
    const transport = vi.fn(); vi.stubGlobal('fetch', transport)
    quota.reserve.mockRejectedValueOnce(new AppError(ErrorCode.PERMISSION_DENIED, '今日 AI 次数已用完'))
    const denied = await call(request)
    expect(denied.ok).toBe(false)
    if (!denied.ok) expect(denied.error.code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(transport).not.toHaveBeenCalled()
    const parsed = await call({ text: '大学城自然妆', config: { areas: [{ id: 'gdu-town', name: '广州大学城', shortName: '大学城', enabled: true }], styleTags: ['日常妆'], sceneTags: ['日常'] }, useAi: false }, 'parse')
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.data).toMatchObject({ source: 'rules' })
  })

  it('已经预留的失败尝试明确回退为规则，不退款或泄露错误原文', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('test-secret-provider-failure') }))
    const result = await call(request)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).toMatchObject({ source: 'rules', notice: expect.stringContaining('AI 暂不可用') })
    expect(quota.reserve).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(result)).not.toContain('test-secret')
  })
})

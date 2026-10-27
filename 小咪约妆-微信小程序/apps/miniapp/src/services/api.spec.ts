import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLegalDocument } from '@makeup-tool/validation'
import { demoConfig } from '../data/seed'

const storage = new Map<string, unknown>()
const request = vi.fn()
const login = vi.fn()
beforeEach(() => {
  vi.resetModules(); storage.clear(); request.mockReset(); login.mockReset()
  vi.stubGlobal('uni', { request, login, getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, value), removeStorageSync: (key: string) => storage.delete(key) })
  vi.stubEnv('VITE_DATA_MODE', 'api')
  vi.stubEnv('VITE_CLOUDBASE_ENV_ID', '')
  vi.stubEnv('VITE_ASSISTANT_API_BASE_URL', 'http://localhost:3001/api')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })

async function prepareAiConsent()
{
  const legal = await import('./legalConsent')
  const document = getLegalDocument('STYLE_AI_SUMMARY')
  legal.configureLegalAccount(() => ({ id: 'account-a', status: 'ACTIVE' }))
  legal.rememberLegalConsent({ id: 'receipt-ai', scene: document.scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: 'a'.repeat(64), accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat', subjectId: 'account-a', subjectType: 'account', acceptedAt: new Date().toISOString(), recordMode: 'server', operatorName: '测试运营主体', contact: 'test@example.invalid', aiProviderName: 'DeepSeek', aiProviderContact: 'provider@example.invalid', aiDataRegion: 'CN' })
}

describe('模式、凭证和助手请求', () => {
  it('Cloud显式登录才保存恢复标记，退出同时清除会话与未完成验证标记', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    login.mockResolvedValue({ code: 'wechat-code' })
    vi.stubGlobal('wx', { cloud: { callFunction: vi.fn().mockResolvedValue({ result: { ok: true, data: { token: 'cloud-session', user: { id: 'cloud-account' } } } }) } })
    const api = await import('./api')
    expect(api.hasSession()).toBe(false)
    await api.loginConsumer(); expect(api.hasSession()).toBe(true)
    api.setPendingPhoneVerification(true); expect(api.hasPendingPhoneVerification()).toBe(true)
    api.clearSession()
    expect(api.hasSession()).toBe(false); expect(api.hasPendingPhoneVerification()).toBe(false)
  })
  it('手机号登录只提交微信凭证和待核对号码，非法号码不会发起请求', async () => {
    storage.set('makeup-tool-api-token', 'pending-session')
    const api = await import('./api')
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { id: 'verified-account', role: 'CONSUMER', phoneBound: true } } })
    await api.bindAccountPhone('wechat-phone-code', ' 13900001234 ')
    expect(request.mock.calls[0]?.[0]).toMatchObject({ url: 'http://localhost:3000/api/auth/phone', data: { code: 'wechat-phone-code', expectedPhone: '13900001234' }, header: { Authorization: 'Bearer pending-session' } })
    await expect(api.bindAccountPhone('other-code', '123')).rejects.toThrow('手机号码')
    expect(request).toHaveBeenCalledOnce()
  })
  it('云手机号绑定也只提交待核对号码，权限由服务响应决定', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    const callFunction = vi.fn().mockResolvedValue({ result: { ok: true, data: { id: 'verified-admin', role: 'ADMIN', phoneBound: true } } })
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api')
    expect((await api.bindAccountPhone('wechat-phone-code', '13900001234')).role).toBe('ADMIN')
    expect(callFunction).toHaveBeenCalledWith({ name: 'auth', data: { action: 'bindPhone', payload: { code: 'wechat-phone-code', expectedPhone: '13900001234' } } })
  })
  it('个人资料REST保存使用本人认证接口，返回账户与资料一起更新', async () => {
    storage.set('makeup-tool-api-token', 'my-session')
    const api = await import('./api')
    const input = { nickname: '晴天小林', avatar: '/static/avatars/sage.svg', bio: '喜欢自然妆' }
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { id: 'my-account', personalProfile: { ...input, updatedAt: '2026-10-09T00:00:00Z' } } } })
    expect((await api.saveAccountPersonalProfile(input)).personalProfile?.nickname).toBe(input.nickname)
    expect(request.mock.calls[0]?.[0]).toMatchObject({ url: 'http://localhost:3000/api/auth/profile', method: 'PATCH', data: input, header: { Authorization: 'Bearer my-session' } })
  })
  it('个人资料云保存保持auth域契约，不提交其他账户标识', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    const callFunction = vi.fn().mockResolvedValue({ result: { ok: true, data: { id: 'cloud-account' } } })
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api')
    const input = { nickname: '云朵小林', avatar: '/static/avatars/cloud.svg', bio: '' }
    await api.saveAccountPersonalProfile(input)
    expect(callFunction).toHaveBeenCalledWith({ name: 'auth', data: { action: 'saveProfile', payload: input } })
    expect(request).not.toHaveBeenCalled()
  })
  it('退出删除所有旧凭证，之后不会恢复旧token', async () => {
    storage.set('aphro-api-token', 'legacy')
    const api = await import('./api')
    expect(api.hasSession()).toBe(true)
    api.clearSession()
    expect(api.hasSession()).toBe(false)
    expect(storage.size).toBe(0)
  })
  it('401清凭证，空或非契约响应返回可理解错误', async () => {
    const api = await import('./api')
    const invalidate = vi.fn(); api.setSessionInvalidationHandler(invalidate)
    storage.set('makeup-tool-api-token', 'expired')
    request.mockResolvedValueOnce({ statusCode: 401, data: { success: false, error: { message: '请重新登录' } } })
    await expect(api.requestApi('/publisher/profile')).rejects.toThrow('请重新登录')
    expect(api.hasSession()).toBe(false)
    expect(invalidate).toHaveBeenCalledOnce()
    request.mockResolvedValueOnce({ statusCode: 502, data: null })
    await expect(api.requestApi('/public/catalog')).rejects.toThrow('响应格式')
  })
  it('cloud未配置环境时明确报错，不静默调用REST', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud')
    const api = await import('./api')
    await expect(api.getPublicCatalog()).rejects.toThrow('CloudBase 环境 ID')
    expect(request).not.toHaveBeenCalled()
  })
  it('旧请求晚返回401不会清除后来登录的新凭证', async () => {
    const api = await import('./api')
    const invalidate = vi.fn(); api.setSessionInvalidationHandler(invalidate)
    storage.set('makeup-tool-api-token', 'old-session')
    let finish!: (value: unknown) => void
    request.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const pending = expect(api.requestApi('/reservations')).rejects.toThrow('旧登录过期')
    storage.set('makeup-tool-api-token', 'new-session')
    finish({ statusCode: 401, data: { success: false, error: { message: '旧登录过期' } } })
    await pending
    expect(storage.get('makeup-tool-api-token')).toBe('new-session')
    expect(invalidate).not.toHaveBeenCalled()
  })
  it('云身份过期清除本机状态，签出前发起的旧云响应不会清除后来身份', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    let finish!: (value: unknown) => void
    const callFunction = vi.fn().mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api'), invalidate = vi.fn()
    api.setSessionInvalidationHandler(invalidate)
    const pending = expect(api.getAccount()).rejects.toThrow('旧身份过期')
    api.clearSession()
    finish({ result: { ok: false, error: { code: 'AUTH_REQUIRED', message: '旧身份过期' } } })
    await pending
    expect(invalidate).not.toHaveBeenCalled()
    callFunction.mockResolvedValueOnce({ result: { ok: false, error: { code: 'AUTH_REQUIRED', message: '请重新登录' } } })
    await expect(api.getAccount()).rejects.toThrow('请重新登录')
    expect(invalidate).toHaveBeenCalledOnce()
  })
  it('主动签出后登录响应晚返回，不重新保存凭证', async () => {
    const api = await import('./api')
    login.mockResolvedValue({ code: 'test-code' })
    let finish!: (value: unknown) => void
    let markStarted!: () => void
    const started = new Promise<void>((resolve) => { markStarted = resolve })
    request.mockImplementationOnce(() => { markStarted(); return new Promise((resolve) => { finish = resolve }) })
    const pending = expect(api.loginPublisher()).rejects.toThrow('登录流程已取消')
    await started
    expect(request).toHaveBeenCalledOnce()
    api.clearSession()
    finish({ statusCode: 200, data: { success: true, data: { token: 'late-token', user: { id: 'old-user' } } } })
    await pending
    expect(api.hasSession()).toBe(false)
  })
  it('正式公示缺失或加载失败时不能记录同意，支持下次重新检查', async () =>
  {
    const api = await import('./api')
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { ready: true, serviceContextHash: 'a'.repeat(64), recordMode: 'server', operatorName: '', contact: '', aiReady: true, aiProviderName: 'DeepSeek', aiProviderContact: '', aiDataRegion: 'CN' } } })
    expect(await api.getLegalServiceStatus()).toMatchObject({ ready: false, aiReady: false })
    request.mockRejectedValueOnce(new Error('status unavailable'))
    await expect(api.getLegalServiceStatus()).rejects.toThrow('status unavailable')
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { ready: true, serviceContextHash: 'a'.repeat(64), recordMode: 'server', operatorName: '测试运营主体', contact: 'test@example.invalid', aiReady: false, aiProviderName: '', aiProviderContact: '', aiDataRegion: '' } } })
    expect(await api.getLegalServiceStatus()).toMatchObject({ ready: true, aiReady: false })
    expect(request).toHaveBeenCalledTimes(3)
  })
  it('用户未选AI时仅使用本地规则', async () => {
    const api = await import('./api')
    expect((await api.parseAssistantDemand('大学城毕业照', demoConfig, false)).source).toBe('rules')
    expect(request).not.toHaveBeenCalled()
  })
  it('demo不发送远程AI需求，可继续本地整理', async () =>
  {
    vi.stubEnv('VITE_DATA_MODE', 'demo')
    const api = await import('./api')
    await expect(api.parseAssistantDemand('大学城毕业照', demoConfig, true)).rejects.toThrow('本机演示')
    expect(request).not.toHaveBeenCalled()
  })
  it('助手失败可降级继续编辑与匹配', async () => {
    const api = await import('./api')
    request.mockRejectedValueOnce(new Error('offline'))
    await prepareAiConsent()
    const result = await api.parseAssistantDemand('大学城毕业照', demoConfig, true, 'receipt-ai')
    expect(result.source).toBe('rules')
    expect(result.demand.scene).toBe('毕业照')
    expect(result.notice).toContain('已切换')
  })
  it('状态连接错误交给界面显示重试，而不冒充未配置', async () => {
    const api = await import('./api')
    request.mockRejectedValueOnce(new Error('offline'))
    await expect(api.getAssistantStatus()).rejects.toThrow('offline')
  })
})


describe('请求合并、写入边界和有界等待', () => {
  it('同一会话并发读取只请求一次，完成后再次进入会重新读取', async () => {
    storage.set('makeup-tool-api-token', 'account-a')
    let finish!: (value: unknown) => void
    request.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const api = await import('./api')
    const pending = Promise.all([api.listBookings('consumer'), api.listBookings('consumer'), api.listBookings('consumer')])
    expect(request).toHaveBeenCalledTimes(1)
    finish({ statusCode: 200, data: { success: true, data: [] } })
    await pending
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: [] } })
    await api.listBookings('consumer')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('不同预约视图和不同登录凭证不共享私有飞行请求', async () => {
    storage.set('makeup-tool-api-token', 'account-a')
    const finishes: Array<(value: unknown) => void> = []
    request.mockImplementation(() => new Promise((resolve) => { finishes.push(resolve) }))
    const api = await import('./api')
    const consumer = api.listBookings('consumer'), artist = api.listBookings('artist')
    storage.set('makeup-tool-api-token', 'account-b')
    const otherAccount = api.listBookings('consumer')
    expect(request).toHaveBeenCalledTimes(3)
    finishes.forEach((finish) => finish({ statusCode: 200, data: { success: true, data: [] } }))
    await Promise.all([consumer, artist, otherAccount])
  })

  it('写入成功后的刷新不复用写入前的旧列表请求', async () => {
    storage.set('makeup-tool-api-token', 'account-a')
    let finishOld!: (value: unknown) => void
    request.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
    const api = await import('./api')
    const old = api.listBookings('consumer')
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { id: 'booking-a' } } })
    await api.requestApi('/reservations/booking-a', { method: 'PATCH', data: { status: 'CANCELLED', reason: '行程调整' } })
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: [{ id: 'fresh-booking' }] } })
    expect((await api.listBookings('consumer'))[0]?.id).toBe('fresh-booking')
    expect(request).toHaveBeenCalledTimes(3)
    finishOld({ statusCode: 200, data: { success: true, data: [{ id: 'old-booking' }] } })
    await old
  })

  it('手动强制公开刷新不等待原有慢目录请求', async () => {
    let finishOld!: (value: unknown) => void
    request.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
    const api = await import('./api')
    const old = api.getPublicCatalog()
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: { works: ['latest'] } } })
    expect((await api.getPublicCatalog(true)).works).toEqual(['latest'])
    expect(request).toHaveBeenCalledTimes(2)
    finishOld({ statusCode: 200, data: { success: true, data: { works: ['old'] } } })
    await old
  })

  it('Cloud同会话同资源合并，不同公开档期和写入后的请求独立', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    const finishes: Array<(value: unknown) => void> = []
    const callFunction = vi.fn().mockImplementation(() => new Promise((resolve) => { finishes.push(resolve) }))
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api')
    const pending = Promise.all([api.listAvailability('artist-a'), api.listAvailability('artist-a'), api.listAvailability('artist-b')])
    expect(callFunction).toHaveBeenCalledTimes(2)
    finishes.forEach((finish) => finish({ result: { ok: true, data: [] } }))
    await pending
    callFunction.mockResolvedValueOnce({ result: { ok: true, data: { id: 'campaign-a' } } })
    await api.callCloud('operations', 'saveCampaign', {})
    callFunction.mockResolvedValueOnce({ result: { ok: true, data: [] } })
    await api.listAvailability('artist-a')
    expect(callFunction).toHaveBeenCalledTimes(4)
  })

  it('Cloud超时释放合并项、可重试，晚到的鉴权错误不能改变会话', async () => {
    vi.useFakeTimers()
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    let finishOld!: (value: unknown) => void
    const callFunction = vi.fn().mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
    vi.stubGlobal('wx', { cloud: { callFunction } })
    const api = await import('./api'), invalidate = vi.fn()
    api.setSessionInvalidationHandler(invalidate)
    const pending = expect(api.getAccount()).rejects.toThrow('加载超时')
    await vi.advanceTimersByTimeAsync(15_000)
    await pending
    callFunction.mockResolvedValueOnce({ result: { ok: true, data: { id: 'account-a' } } })
    expect((await api.getAccount()).id).toBe('account-a')
    expect(callFunction).toHaveBeenCalledTimes(2)
    finishOld({ result: { ok: false, error: { code: 'AUTH_REQUIRED', message: '过期响应' } } })
    await Promise.resolve()
    expect(invalidate).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('REST桥接未结束也会退出等待，重试不会被旧请求卡住', async () => {
    vi.useFakeTimers()
    request.mockReturnValueOnce(new Promise(() => {}))
    const api = await import('./api')
    const pending = expect(api.listClients()).rejects.toThrow('加载超时')
    await vi.advanceTimersByTimeAsync(15_000)
    await pending
    request.mockResolvedValueOnce({ statusCode: 200, data: { success: true, data: [] } })
    expect(await api.listClients()).toEqual([])
    expect(request).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('Cloud助手超时仍生成本地需求卡，不让用户一直等待', async () => {
    vi.useFakeTimers()
    vi.stubEnv('VITE_DATA_MODE', 'cloud'); vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'test-env')
    vi.stubGlobal('wx', { cloud: { callFunction: vi.fn().mockReturnValue(new Promise(() => {})) } })
    const api = await import('./api')
    await prepareAiConsent()
    const pending = api.parseAssistantDemand('大学城毕业照', demoConfig, true, 'receipt-ai')
    await vi.advanceTimersByTimeAsync(35_000)
    const result = await pending
    expect(result.source).toBe('rules')
    expect(result.notice).toContain('已切换')
  })
})

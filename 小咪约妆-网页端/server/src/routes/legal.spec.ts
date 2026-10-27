import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLegalDocument } from '@makeup-tool/validation'
import { env } from '../config/env.js'
import { requestContext, errorHandler } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { UserModel } from '../models/User.js'
import { LegalConsentModel } from '../models/LegalConsent.js'
import { legalServiceStatus, useLegalConsent } from '../services/legalConsent.js'
import { createAssistantGateway } from '../assistant-gateway.js'
import legalRoutes from './legal.js'
import assistantRoutes from './assistant.js'

const records = new Map<string, Record<string, unknown>>()
const subject = '000000000000000000000001'
const bearer = issueToken({ sub: subject, kind: 'user', role: 'CONSUMER' })
const nativeFetch = fetch
let server: Server
let gateway: Server
let base: string
let gatewayBase: string

function query(value: unknown)
{
  return { session() { return this }, select() { return this }, lean: async () => structuredClone(value) }
}
function legalInput(scene: 'FACE_LOCAL_ANALYSIS' | 'STYLE_AI_SUMMARY' | 'BOOKING_SERVICE' = 'BOOKING_SERVICE')
{
  const document = getLegalDocument(scene)
  return { scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: legalServiceStatus().serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'web' }
}
async function request(path: string, data?: unknown, authenticated = true, requestBase = base)
{
  const response = await nativeFetch(`${requestBase}${path}`, { method: data === undefined ? 'GET' : 'POST', headers: { ...(authenticated ? { authorization: `Bearer ${bearer}` } : {}), 'content-type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) })
  return { status: response.status, body: await response.json() as { success: boolean; data: Record<string, unknown>; error?: { code: string } } }
}

beforeAll(async () =>
{
  const app = express()
  app.use(requestContext, express.json())
  app.use('/legal', legalRoutes)
  app.use('/assistant', assistantRoutes)
  app.use(errorHandler)
  server = app.listen(0, '127.0.0.1')
  gateway = createAssistantGateway().listen(0, '127.0.0.1')
  await Promise.all([server, gateway].map(instance => new Promise<void>(resolve => instance.once('listening', resolve))))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  gatewayBase = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/api`
})
beforeEach(() =>
{
  records.clear()
  env.LEGAL_OPERATOR_NAME = '测试主体'
  env.LEGAL_CONTACT = 'test@example.test'
  env.LEGAL_AI_PROVIDER_NAME = 'DeepSeek'
  env.LEGAL_AI_PROVIDER_CONTACT = 'privacy@deepseek.com'
  env.LEGAL_AI_DATA_REGION = 'CN'
  env.AI_API_BASE_URL = 'https://api.deepseek.com'
  env.DEEPSEEK_API_KEY = 'unit-test-key'
  vi.spyOn(UserModel, 'findById').mockReturnValue(query({ role: 'CONSUMER', status: 'ACTIVE', phone: '13800000000', phoneVerifiedAt: new Date() }) as never)
  vi.spyOn(LegalConsentModel, 'create').mockImplementation(async value =>
  {
    const data = value as unknown as Record<string, unknown>
    records.set(String(data.id), structuredClone(data))
    return data as never
  })
  vi.spyOn(LegalConsentModel, 'findById').mockImplementation(id => query(records.get(String(id))) as never)
  vi.spyOn(LegalConsentModel, 'findOneAndUpdate').mockImplementation((value, update) =>
  {
    const filter = value as unknown as Record<string, unknown>
    const stored = records.get(String(filter._id))
    const matches = stored && Object.entries(filter).every(([key, expected]) => typeof expected === 'object' && expected && '$exists' in expected ? (stored[key] !== undefined) === (expected as { $exists: boolean }).$exists : stored[key] === expected)
    if (!matches || !stored) return query(null) as never
    const changes = update as { $set?: Record<string, unknown>; $inc?: Record<string, number> }
    const next = { ...stored, ...changes.$set }
    for (const [key, increment] of Object.entries(changes.$inc || {})) next[key] = Number(next[key] || 0) + increment
    records.set(String(filter._id), next)
    return query(next) as never
  })
})
afterEach(() =>
{
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
afterAll(async () =>
{
  await Promise.all([server, gateway].map(instance => new Promise<void>(resolve => instance.close(() => resolve()))))
})

describe('REST法律凭证与远程处理门槛', () =>
{
  it('读取就绪状态不需登录，主体未填时不能创建正式凭证', async () =>
  {
    env.LEGAL_OPERATOR_NAME = ''
    expect((await request('/legal/status', undefined, false)).body.data).toMatchObject({ ready: false, aiReady: false, recordMode: 'server' })
    expect((await request('/legal/consents', legalInput())).status).toBe(503)
    expect((await request('/legal/consents', legalInput(), false)).status).toBe(401)
    expect(records.size).toBe(0)
  })

  it('单独校验18+和各项确认，服务端生成主体及时间并最小化留存', async () =>
  {
    for (const invalid of [{ adultConfirmed: false }, { accepted: false }, { dataProcessingConfirmed: false }, { contentHash: 'forged' }, { subjectId: 'forged' }, { acceptedAt: 'forged' }])
    {
      expect((await request('/legal/consents', { ...legalInput(), ...invalid })).status).toBe(422)
    }
    const created = await request('/legal/consents', legalInput())
    expect(created.status).toBe(201)
    expect(created.body.data).toMatchObject({ subjectId: subject, recordMode: 'server', operatorName: '测试主体', adultConfirmed: true, processingBasis: 'CONSENT' })
    expect(Number.isFinite(Date.parse(String(created.body.data.acceptedAt)))).toBe(true)
    expect(JSON.stringify([...records.values()])).not.toMatch(/photo|landmarks|birth|identityCard|ipAddress/)
  })

  it('弹窗展示后主体配置发生变化时拒绝保存旧上下文确认', async () =>
  {
    const input = legalInput()
    env.LEGAL_CONTACT = 'changed@example.test'
    expect((await request('/legal/consents', input)).status).toBe(422)
    expect(records.size).toBe(0)
  })

  it('预约凭证单次绑定使用同一事务，跨账号、撤回及过期凭证都被拒', async () =>
  {
    const created = await request('/legal/consents', legalInput())
    const id = String(created.body.data.id)
    const session = {} as never
    await expect(useLegalConsent(id, 'BOOKING_SERVICE', 'another-account', { session, bookingId: 'booking-a' })).rejects.toMatchObject({ code: 'LEGAL_CONSENT_REQUIRED' })
    await expect(useLegalConsent(id, 'BOOKING_SERVICE', subject, { session, bookingId: 'booking-a' })).resolves.toMatchObject({ bookingId: 'booking-a' })
    expect(vi.mocked(LegalConsentModel.findOneAndUpdate).mock.calls.at(-1)?.[2]).toMatchObject({ session, new: true })
    await expect(useLegalConsent(id, 'BOOKING_SERVICE', subject, { session, bookingId: 'booking-b' })).rejects.toMatchObject({ code: 'LEGAL_CONSENT_ALREADY_USED' })
    const withdrawn = await request(`/legal/consents/${id}/withdraw`, {})
    expect(withdrawn.body.data.withdrawnAt).toEqual(expect.any(String))
    expect(records.get(id)?.bookingId).toBe('booking-a')
    expect(records.has(id)).toBe(true)
    await expect(useLegalConsent(id, 'BOOKING_SERVICE', subject, { session, bookingId: 'booking-c' })).rejects.toMatchObject({ code: 'LEGAL_CONSENT_REQUIRED' })
    const next = await request('/legal/consents', legalInput())
    records.get(String(next.body.data.id))!.contentHash = 'forged'
    await expect(useLegalConsent(next.body.data.id, 'BOOKING_SERVICE', subject, { session, bookingId: 'booking-d' })).rejects.toMatchObject({ code: 'LEGAL_CONSENT_REQUIRED' })
  })

  it('远程需求与妆造入口拒绝匿名、缺凭证、已撤回和不明接收方', async () =>
  {
    const transport = vi.fn(async () => { throw new Error('provider unavailable') })
    vi.stubGlobal('fetch', transport)
    const input = { text: '自然妆', config: { areas: [{ id: 'sysu-zhuhai', name: '中大珠海', shortName: '中大珠海', enabled: true }], styleTags: ['日常妆'], sceneTags: ['日常'] }, useAi: true }
    expect((await request('/assistant/parse', input, false)).status).toBe(401)
    expect((await request('/assistant/parse', input)).status).toBe(422)
    const created = await request('/legal/consents', legalInput('STYLE_AI_SUMMARY'))
    const id = String(created.body.data.id)
    expect((await request('/assistant/parse', { ...input, consentReceiptId: id })).status).toBe(200)
    expect(transport).toHaveBeenCalledTimes(1)
    await request(`/legal/consents/${id}/withdraw`, {})
    expect((await request('/assistant/parse', { ...input, consentReceiptId: id })).status).toBe(422)
    env.LEGAL_AI_DATA_REGION = ''
    expect((await request('/legal/consents', legalInput('STYLE_AI_SUMMARY'))).status).toBe(503)
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('无数据库独立网关关闭远程style和parse，但本地需求整理仍可使用', async () =>
  {
    const transport = vi.fn()
    vi.stubGlobal('fetch', transport)
    expect((await request('/assistant/status', undefined, false, gatewayBase)).body.data).toMatchObject({ configured: false, mode: 'rules' })
    expect((await request('/assistant/style', {}, false, gatewayBase)).status).toBe(403)
    const input = { text: '自然妆', config: { areas: [{ id: 'sysu-zhuhai', name: '中大珠海', shortName: '中大珠海', enabled: true }], styleTags: ['日常妆'], sceneTags: ['日常'] }, useAi: true }
    expect((await request('/assistant/parse', input, false, gatewayBase)).status).toBe(403)
    expect((await request('/assistant/parse', { ...input, useAi: false }, false, gatewayBase)).status).toBe(200)
    expect(transport).not.toHaveBeenCalled()
  })
})

import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserRole, type SessionUser } from '@makeup-tool/contracts'
import { env } from '../config/env.js'
import { AppError, errorHandler, requestContext, sendData } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { requireAdminUser } from '../middleware/auth.js'
import { UserModel, type IUser } from '../models/User.js'
import { exchangeWechatCode, exchangeWechatPhoneCode } from '../services/wechat.js'
import authRoutes from './auth.js'

vi.mock('../services/wechat.js', () => ({ exchangeWechatCode: vi.fn(), exchangeWechatPhoneCode: vi.fn() }))
type RecordUser = IUser & { _id: Types.ObjectId }
const adminPhone = '13800000009', otherPhone = '13800000008', openid = 'verified-owner-wechat'
const records = new Map<string, RecordUser>()
const date = new Date('2026-10-11T00:00:00.000Z')
let server: Server, base: string
function query<T>(value: T) { const ref = { select: () => ref, lean: async () => value }; return ref }
function existing(input: Partial<RecordUser> = {}): RecordUser {
  const user: RecordUser = { _id: new Types.ObjectId(), openid, role: 'CONSUMER', status: 'ACTIVE', createdAt: date, updatedAt: date, ...input }
  records.set(String(user._id), user); return user
}
function token(user: RecordUser, role = user.role === 'ADMIN' ? 'ADMIN' : 'CONSUMER') {
  return issueToken({ sub: String(user._id), kind: 'user', role: role as 'ADMIN' | 'CONSUMER' | 'PUBLISHER' })
}
async function request(path: string, body?: unknown, bearer?: string, method = 'POST') {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  return { status: response.status, body: await response.json() as { data?: SessionUser | { user: SessionUser; token: string }; error?: { code: string } } }
}
beforeAll(async () => {
  const app = express(); app.use(requestContext, express.json()); app.use('/auth', authRoutes)
  app.get('/admin-probe', requireAdminUser, (_req, res) => sendData(res, { access: true }))
  app.use(errorHandler)
  server = app.listen(0, '127.0.0.1'); await new Promise<void>((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
beforeEach(() => {
  records.clear(); env.adminPhones = new Set([adminPhone]); env.adminOpenids = new Set(['legacy-admin'])
  vi.mocked(exchangeWechatCode).mockReset().mockResolvedValue(openid)
  vi.mocked(exchangeWechatPhoneCode).mockReset().mockResolvedValue(adminPhone)
  vi.spyOn(UserModel, 'findById').mockImplementation((id) => query(records.get(String(id)) || null) as never)
  vi.spyOn(UserModel, 'findOne').mockImplementation((filter) => query([...records.values()].find((user) => user.openid === (filter as unknown as { openid: string }).openid) || null) as never)
  vi.spyOn(UserModel, 'create').mockImplementation(async (input) => { const user = existing(input as unknown as Partial<RecordUser>); return { toObject: () => user } as never })
  vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementation((filter, update) => {
    const fields = filter as { _id?: string; openid?: string }
    const user = fields._id ? records.get(String(fields._id)) : [...records.values()].find((item) => item.openid === fields.openid)
    if (!user || !['ACTIVE', 'NORMAL'].includes(user.status)) return query(null) as never
    const values = (update as { $set: Partial<RecordUser> }).$set
    if (values.phone && [...records.values()].some((item) => item !== user && item.phone === values.phone && item.phoneVerifiedAt)) throw Object.assign(new Error('duplicate verified phone'), { code: 11000 })
    Object.assign(user, values); return query(user) as never
  })
  vi.spyOn(UserModel, 'findByIdAndUpdate').mockImplementation((id, update) => {
    const user = records.get(String(id)); if (user) Object.assign(user, (update as { $set: Partial<RecordUser> }).$set)
    return query(user || null) as never
  })
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())) })

describe('Verified phone administrator REST policy', () => {
  it.each(['CONSUMER', 'PUBLISHER'] as const)('promotes the verified allowlisted owner from %s, retaining the same account and refusing a client role downgrade', async (role) => {
    const current = existing({ role, personalProfile: { nickname: '原有用户', avatar: '', bio: '保留资料', updatedAt: date } })
    const first = await request('/auth/wechat', { code: 'real-wx-code', role, phone: adminPhone, phoneBound: true })
    expect((first.body.data as { user: SessionUser }).user.role).toBe(role)
    const bound = await request('/auth/phone', { code: 'real-phone-code', expectedPhone: adminPhone }, token(current))
    expect(bound.status).toBe(200); expect(bound.body.data).toMatchObject({ id: String(current._id), role: UserRole.ADMIN, phoneMasked: '138****0009', personalProfile: { bio: '保留资料' } })
    expect(bound.body.data).not.toHaveProperty('phone'); expect(bound.body.data).not.toHaveProperty('openid')
    expect((await request('/admin-probe', undefined, token(current), 'GET')).status).toBe(200)
    const switched = await request('/auth/role', { role: role === 'CONSUMER' ? 'PUBLISHER' : 'CONSUMER' }, token(current))
    expect(switched.status).toBe(200); expect(switched.body.data).toMatchObject({ role: UserRole.ADMIN })
    const again = await request('/auth/wechat', { code: 'real-wx-code', role })
    expect((again.body.data as { user: SessionUser }).user).toMatchObject({ id: String(current._id), role: UserRole.ADMIN })
    expect(records.size).toBe(1)
  })

  it('never accepts an entered phone, forged ADMIN token or requested role as administrator proof', async () => {
    const current = existing({ role: 'ADMIN', phone: adminPhone })
    expect((await request('/admin-probe', undefined, token(current, 'ADMIN'), 'GET')).status).toBe(403)
    expect((await request('/auth/wechat', { code: 'real-wx-code', role: 'ADMIN', phone: adminPhone })).status).toBe(422)
    expect((await request('/auth/role', { role: 'PUBLISHER' }, token(current))).body.error?.code).toBe('PHONE_BINDING_REQUIRED')
    vi.mocked(exchangeWechatPhoneCode).mockRejectedValueOnce(new AppError(422, 'PHONE_BINDING_FAILED', '授权凭证无效'))
    const before = JSON.stringify([...records.values()])
    expect((await request('/auth/phone', { code: 'forged-code', phone: adminPhone }, token(current))).status).toBeGreaterThanOrEqual(400)
    expect(JSON.stringify([...records.values()])).toBe(before)
  })

  it('compares entered and authorized phones before writing, and ignores any forged phone field', async () => {
    const current = existing()
    const mismatch = await request('/auth/phone', { code: 'good-code', expectedPhone: otherPhone }, token(current))
    expect(mismatch.status).toBe(422); expect(mismatch.body.error?.code).toBe('PHONE_MISMATCH')
    expect(UserModel.findOneAndUpdate).not.toHaveBeenCalled(); expect(current.phone).toBeUndefined()
    expect((await request('/auth/phone', { code: 'good-code', expectedPhone: '123' }, token(current))).status).toBe(422)
    vi.mocked(exchangeWechatPhoneCode).mockResolvedValueOnce(otherPhone)
    const normal = await request('/auth/phone', { code: 'good-code', phone: adminPhone, role: 'ADMIN' }, token(current))
    expect(normal.body.data).toMatchObject({ role: 'CONSUMER', phoneMasked: '138****0008' })
  })

  it('re-evaluates existing ADMIN claims immediately when verification, allowlist or bound phone changes', async () => {
    const current = existing({ role: 'ADMIN', phone: adminPhone, phoneVerifiedAt: date })
    const bearer = token(current)
    expect((await request('/admin-probe', undefined, bearer, 'GET')).status).toBe(200)
    env.adminPhones = new Set([otherPhone])
    expect((await request('/admin-probe', undefined, bearer, 'GET')).status).toBe(403)
    expect((await request('/auth/me', undefined, bearer, 'GET')).body.data).toMatchObject({ role: 'CONSUMER' })
    env.adminPhones = new Set([adminPhone]); vi.mocked(exchangeWechatPhoneCode).mockResolvedValueOnce(otherPhone)
    expect((await request('/auth/phone', { code: 'new-phone-code' }, bearer)).body.data).toMatchObject({ role: 'CONSUMER' })
    expect(current.role).toBe('CONSUMER'); expect((await request('/admin-probe', undefined, bearer, 'GET')).status).toBe(403)
  })

  it('does not grant phone administrator access to mock identities or legacy openids under the strict phone policy', async () => {
    for (const identity of ['mock_untrusted', 'demo_identity', 'legacy-admin']) {
      const current = existing({ openid: identity, role: 'ADMIN', phone: identity === 'legacy-admin' ? otherPhone : adminPhone, phoneVerifiedAt: date })
      vi.mocked(exchangeWechatCode).mockResolvedValueOnce(identity)
      expect((await request('/auth/wechat', { code: 'code', role: 'PUBLISHER' })).body.data).toMatchObject({ user: { role: 'PUBLISHER' } })
      expect((await request('/admin-probe', undefined, token(current, 'ADMIN'), 'GET')).status).toBe(403)
    }
  })

  it('rejects duplicate phone ownership and disabled accounts without changing their identity', async () => {
    existing({ openid: 'owner-first', phone: adminPhone, phoneVerifiedAt: date })
    const current = existing({ openid: 'owner-second' })
    expect((await request('/auth/phone', { code: 'same-phone-code' }, token(current))).body.error?.code).toBe('PHONE_ALREADY_BOUND')
    expect(current.phone).toBeUndefined(); expect(current.role).toBe('CONSUMER')
    current.status = 'DISABLED'; vi.mocked(exchangeWechatCode).mockResolvedValueOnce(current.openid)
    expect((await request('/auth/wechat', { code: 'wx-code' })).body.error?.code).toBe('ACCOUNT_DISABLED')
    const called = vi.mocked(exchangeWechatPhoneCode).mock.calls.length
    expect((await request('/auth/phone', { code: 'another-code' }, token(current))).body.error?.code).toBe('ACCOUNT_DISABLED')
    expect(exchangeWechatPhoneCode).toHaveBeenCalledTimes(called)
  })
})

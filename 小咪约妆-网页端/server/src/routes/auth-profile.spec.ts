import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountStatus, UserRole, type SessionUser } from '@makeup-tool/contracts'
import { env } from '../config/env.js'
import { errorHandler, requestContext } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { ArtistProfileModel, UserModel } from '../models/index.js'
import { type IUser } from '../models/User.js'
import authRoutes, { accountView } from './auth.js'

const userId = new Types.ObjectId()
const foreignId = new Types.ObjectId()
const date = new Date('2026-10-08T01:00:00.000Z')
const profileInput = { gender: 'female' as const, nickname: '小咪', avatar: '/static/avatars/cloud.svg', bio: '喜欢自然妆' }
let server: Server, base: string

function account(role: IUser['role'] = 'CONSUMER', status: IUser['status'] = 'ACTIVE'): IUser & { _id: Types.ObjectId } {
  return { _id: userId, openid: 'private-wechat-identity', role, status, phone: role === 'ADMIN' ? '13800000009' : '13812345678', phoneVerifiedAt: date, createdAt: date, updatedAt: date }
}
function query<T>(value: T) {
  const ref = { select: () => ref, lean: async () => value }
  return ref
}
async function request(data?: unknown, method = 'PATCH', token = issueToken({ sub: String(userId), kind: 'user', role: 'CONSUMER' })) {
  const response = await fetch(`${base}${method === 'GET' ? '/me' : '/profile'}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data === undefined ? {} : { 'content-type': 'application/json' }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) })
  return { status: response.status, body: await response.json() as { success: boolean; data?: SessionUser; error?: { code: string } } }
}
beforeAll(async () => {
  const app = express(); app.use(requestContext, express.json()); app.use('/auth', authRoutes); app.use(errorHandler)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth`
})
afterEach(() => vi.restoreAllMocks())
beforeEach(() => { env.adminPhones = new Set(['13800000009']); env.adminOpenids = new Set() })
afterAll(async () => { if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })

describe('REST private personal identity', () => {
  it.each(['CONSUMER', 'PUBLISHER', 'ADMIN'] as const)('allows phone-bound %s to update only their own identity without touching the reviewed artist profile', async (role) => {
    const current = account(role)
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(current) as never)
    const updated = vi.spyOn(UserModel, 'findOneAndUpdate').mockReturnValue(query({ ...current, personalProfile: { ...profileInput, updatedAt: date } }) as never)
    const artistWrite = vi.spyOn(ArtistProfileModel, 'findOneAndUpdate')
    const result = await request({ ...profileInput, userId: String(foreignId), personalProfile: { nickname: '伪造' }, role: 'ADMIN', status: 'DISABLED', updatedAt: 'forged', openid: 'forged', phone: '13900000000' })
    expect(result.status).toBe(200)
    expect(result.body.data).toMatchObject({ id: String(userId), role: UserRole[role], status: AccountStatus.ACTIVE, personalProfile: { ...profileInput, updatedAt: date.toISOString() } })
    const [filter, mutation, options] = updated.mock.calls[0]!
    expect(filter).toMatchObject({ _id: String(userId), status: { $in: ['ACTIVE', 'NORMAL'] }, phoneVerifiedAt: { $type: 'date' } })
    expect(mutation).toEqual({ $set: { personalProfile: { ...profileInput, updatedAt: expect.any(Date) } } })
    expect(options).toMatchObject({ new: true, runValidators: true })
    expect(artistWrite).not.toHaveBeenCalled()
    expect(result.body.data).not.toHaveProperty('phone'); expect(result.body.data).not.toHaveProperty('openid')
  })

  it('requires login and verified phone before allowing a write', async () => {
    const lookup = vi.spyOn(UserModel, 'findById').mockReturnValue(query({ ...account(), phoneVerifiedAt: undefined }) as never)
    const update = vi.spyOn(UserModel, 'findOneAndUpdate')
    expect((await request(profileInput, 'PATCH', '')).status).toBe(401)
    expect(lookup).not.toHaveBeenCalled()
    const unbound = await request(profileInput)
    expect(unbound.status).toBe(403); expect(unbound.body.error?.code).toBe('PHONE_BINDING_REQUIRED')
    expect(update).not.toHaveBeenCalled()
  })

  it.each(['DISABLED', 'FROZEN', 'DEACTIVATED'] as const)('blocks %s accounts before validation or persistence', async (status) => {
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(account('CONSUMER', status)) as never)
    const update = vi.spyOn(UserModel, 'findOneAndUpdate')
    const result = await request(profileInput)
    expect(result.status).toBe(403); expect(result.body.error?.code).toBe('ACCOUNT_DISABLED'); expect(update).not.toHaveBeenCalled()
  })

  it('refuses a save if account or phone verification changes after authentication', async () => {
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(account()) as never)
    vi.spyOn(UserModel, 'findOneAndUpdate').mockReturnValue(query(null) as never)
    const result = await request(profileInput)
    expect(result.status).toBe(403); expect(result.body.error?.code).toBe('PERMISSION_DENIED')
  })

  it('rechecks account status when reading the private identity after authentication', async () => {
    vi.spyOn(UserModel, 'findById').mockReturnValueOnce(query(account()) as never).mockReturnValueOnce(query(account('CONSUMER', 'DISABLED')) as never)
    const result = await request(undefined, 'GET')
    expect(result.status).toBe(403); expect(result.body.error?.code).toBe('ACCOUNT_DISABLED')
    expect(result.body).not.toHaveProperty('data')
  })

  it('validates nickname, introduction and persistent avatar before persistence', async () => {
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(account()) as never)
    const update = vi.spyOn(UserModel, 'findOneAndUpdate')
    for (const invalid of [{ ...profileInput, nickname: '咪' }, { ...profileInput, bio: '字'.repeat(81) }, { ...profileInput, avatar: 'javascript:alert(1)' }, { ...profileInput, avatar: 'https://evil.test/uploads/avatar.png' }, { ...profileInput, avatar: 'wxfile://tmp/avatar.png' }]) {
      const result = await request(invalid)
      expect(result.status).toBe(422); expect(result.body.error?.code).toBe('VALIDATION_ERROR')
    }
    expect(update).not.toHaveBeenCalled()
    const avatar = `${env.PUBLIC_BASE_URL}/uploads/1760000000000-image.webp`
    update.mockReturnValue(query({ ...account(), personalProfile: { ...profileInput, avatar, updatedAt: date } }) as never)
    expect((await request({ ...profileInput, avatar })).status).toBe(200)
  })

  it('returns persisted identity only on the owner auth view and leaves legacy accounts optional', async () => {
    const current = { ...account(), personalProfile: { ...profileInput, updatedAt: date } }
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(current) as never)
    expect((await request(undefined, 'GET')).body.data?.personalProfile).toEqual({ ...profileInput, updatedAt: date.toISOString() })
    expect(accountView(current)).not.toHaveProperty('personalProfile')
    expect(accountView(account(), true)).not.toHaveProperty('personalProfile')
    await expect(new UserModel({ ...account(), personalProfile: { ...profileInput, nickname: '😀'.repeat(20), bio: '😀'.repeat(80), updatedAt: date } }).validate()).resolves.toBeUndefined()
    await expect(new UserModel({ ...account(), personalProfile: { ...profileInput, nickname: '字'.repeat(21), updatedAt: date } }).validate()).rejects.toThrow('昵称')
  })
})

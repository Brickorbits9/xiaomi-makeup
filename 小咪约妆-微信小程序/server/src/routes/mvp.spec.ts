import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { createApp } from '../app.js'
import { issueToken } from '../lib/tokens.js'
import { AppConfigModel, ArtistProfileModel, FeedbackReportModel, UserModel, WorkModel } from '../models/index.js'
import { FeedbackReason } from '@makeup-tool/contracts'
import { env } from '../config/env.js'

const userId = new Types.ObjectId()
const profileId = new Types.ObjectId()
const workId = new Types.ObjectId()
const date = new Date('2026-10-08T01:00:00.000Z')
let server: Server, base: string
const publisherToken = issueToken({ sub: String(userId), kind: 'user', role: 'PUBLISHER' })

function query<T>(value: T) {
  const ref = { select: () => ref, sort: () => ref, limit: () => ref, lean: async () => value, then: (resolve: (value: T) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve(value).then(resolve, reject) }
  return ref
}
function user(role = 'PUBLISHER', status = 'ACTIVE') { vi.spyOn(UserModel, 'findById').mockReturnValue(query({ openid: 'verified-wechat-identity', role, status, phone: role === 'ADMIN' ? '13800000009' : '13800000001', phoneVerifiedAt: date, personalProfile: { gender: 'female' } }) as never) }
async function request(path: string, data?: unknown, method = 'GET', token = publisherToken) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data === undefined ? {} : { 'content-type': 'application/json' }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) })
  return { status: response.status, body: await response.json() as { success: boolean; data: Record<string, unknown> | unknown[] | null; error?: { code: string; message: string } } }
}
const profileForm = () => ({ serviceGenderScope: 'all', displayName: '测试妆造', avatar: 'https://example.test/avatar.png', bio: '校园写真和社团演出的完整测试资料。', areaIds: ['sysu-zhuhai'], styles: ['写真妆'], scenes: ['写真拍摄'], referencePrice: 300, services: [{ id: 'service', name: '写真妆', description: '妆面和发型', referencePrice: 300, priceUnit: '次', durationMinutes: 60, inclusions: ['简单发型'], supportsOnSite: true, maxPeople: 3 }], serviceNotes: '', contacts: { wechatId: 'authorized_wechat', phone: '13800000001', showWechat: true, showPhone: false, contactConsentAt: date.toISOString() } })
const workForm = () => ({ image: 'https://example.test/work.png', title: '校园写真妆', description: '校园写真妆测试作品及基础发型。', tags: [], style: '写真妆', scene: '写真拍摄', areaId: 'sysu-zhuhai', referencePrice: 300, rightsConfirmed: true })

beforeAll(async () => {
  server = createApp().listen(0, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
})
afterEach(() => vi.restoreAllMocks())
beforeEach(() => { vi.spyOn(AppConfigModel, 'findOne').mockReturnValue(query({ areas: [{ id: 'sysu-zhuhai', enabled: true }] }) as never); env.adminPhones = new Set(['13800000009']); env.adminOpenids = new Set() })
afterAll(async () => { if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })

describe('REST MVP contract', () => {
  it.each([FeedbackReason.GAMBLING, FeedbackReason.DRUGS, FeedbackReason.ILLEGAL_REDIRECT])('allows anonymous %s reports with the shared reason enum', async (reason) => {
    const created = vi.spyOn(FeedbackReportModel, 'create').mockImplementation(async (body) => new FeedbackReportModel({ ...body as object, createdAt: date, updatedAt: date }) as never)
    const response = await request('/feedback-reports', { targetType: 'WORK', targetId: String(workId), reason, description: '该作品存在需要人工核查的风险线索' }, 'POST', '')
    expect(response.status).toBe(201); expect(response.body.data).toMatchObject({ reason, status: 'PENDING' })
    expect(created).toHaveBeenCalledOnce()
    await expect(new FeedbackReportModel({ targetType: 'WORK', targetId: String(workId), reason, description: '需要人工核查', status: 'PENDING' }).validate()).resolves.toBeUndefined()
  })
  it('handles first-time publishers and saves unfinished drafts while stripping server-owned fields', async () => {
    user()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(null) as never)
    expect((await request('/publisher/profile', undefined, 'GET', '')).status).toBe(401)
    expect((await request('/publisher/profile')).body.data).toBeNull()
    expect((await request('/publisher/works')).body.data).toEqual([])
    const draft = { ...profileForm(), displayName: '', avatar: '', bio: '', areaIds: [], styles: [], services: [] }
    const update = vi.spyOn(ArtistProfileModel, 'findOneAndUpdate').mockReturnValue(query({ ...draft, _id: profileId, userId, status: 'DRAFT', disabled: false, createdAt: date, updatedAt: date }) as never)
    const response = await request('/publisher/profile', { ...draft, id: 'foreign-id', userId: 'foreign-user', disabled: true, status: 'APPROVED' }, 'PUT')
    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({ id: String(profileId), userId: String(userId), status: 'DRAFT', createdAt: date.toISOString() })
    const written = update.mock.calls[0]?.[1] as { $set: Record<string, unknown>; $unset: Record<string, number> }
    expect(written.$set).not.toHaveProperty('userId'); expect(written.$set).not.toHaveProperty('disabled'); expect(written.$set.status).toBe('DRAFT'); expect(written.$unset.rejectReason).toBe(1)
    await expect(new ArtistProfileModel({ ...draft, userId }).validate()).resolves.toBeUndefined()
  })

  it('requires complete data on submission and returns consistent nested dates and service fields', async () => {
    user()
    const profile = new ArtistProfileModel({ ...profileForm(), _id: profileId, userId, status: 'DRAFT', createdAt: date, updatedAt: date })
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(profile) as never)
    vi.spyOn(profile, 'save').mockResolvedValue(profile)
    const response = await request('/publisher/profile/submit', {}, 'POST')
    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({ id: String(profileId), status: 'PENDING', contacts: { contactConsentAt: date.toISOString() }, services: [{ durationMinutes: 60, maxPeople: 3 }] })
    const work = new WorkModel({ ...workForm(), _id: workId, artistId: profileId, title: '', image: '', rightsConfirmed: false })
    vi.spyOn(WorkModel, 'findOne').mockReturnValue(query(work) as never)
    const save = vi.spyOn(work, 'save').mockResolvedValue(work)
    expect((await request(`/publisher/works/${workId}/submit`, {}, 'POST')).status).toBe(422)
    expect(save).not.toHaveBeenCalled()
    await expect(work.validate()).resolves.toBeUndefined()
    expect((await request('/publisher/works', { ...workForm(), image: 'wxfile://tmp.png' }, 'POST')).status).toBe(422)
  })

  it('returns authorized contacts, filters public works by active owner and does not truncate at 200', async () => {
    vi.spyOn(UserModel, 'find').mockReturnValue(query([{ _id: userId }]) as never)
    vi.spyOn(AppConfigModel, 'findOne').mockReturnValue(query({ _id: profileId, key: 'main', defaultAreaId: 'sysu-zhuhai', areas: [], styleTags: [], sceneTags: [], priceRanges: [], supportNotice: '', updatedAt: date }) as never)
    const profileQuery = vi.spyOn(ArtistProfileModel, 'find').mockReturnValue(query([{ ...profileForm(), _id: profileId, userId, status: 'APPROVED', disabled: false, createdAt: date, updatedAt: date }]) as never)
    const works = Array.from({ length: 205 }, (_, index) => ({ ...workForm(), _id: new Types.ObjectId(), artistId: profileId, title: `测试作品${index}`, status: 'APPROVED', createdAt: date, updatedAt: date }))
    vi.spyOn(WorkModel, 'find').mockReturnValue(query(works) as never)
    const response = await request('/public/catalog')
    expect(response.status).toBe(200)
    const catalog = response.body.data as { artists: Array<{ contacts: unknown; publicContact: unknown }>; works: unknown[] }
    expect(catalog.works).toHaveLength(205)
    expect(catalog.artists[0]?.publicContact).toEqual({ wechatId: 'authorized_wechat' })
    expect(catalog.artists[0]?.contacts).toEqual({ wechatId: '', phone: '', showWechat: false, showPhone: false })
    expect(profileQuery.mock.calls[0]?.[0]).toMatchObject({ disabled: false, userId: { $in: [userId] } })
  })

  it('serializes moderation results and prevents stale draft approval or disabled profile reactivation', async () => {
    user('ADMIN')
    const current = { ...profileForm(), _id: profileId, userId, status: 'PENDING', disabled: false, createdAt: date, updatedAt: date }
    const lookup = vi.spyOn(ArtistProfileModel, 'findById').mockReturnValue(query(current) as never)
    vi.spyOn(ArtistProfileModel, 'findOneAndUpdate').mockReturnValue(query({ ...current, status: 'APPROVED' }) as never)
    const moderation = await import('../models/ModerationAction.js')
    vi.spyOn(moderation.ModerationActionModel, 'create').mockResolvedValue({} as never)
    const response = await request(`/admin/profiles/${profileId}`, { status: 'APPROVED', reason: '资料完整' }, 'PATCH')
    expect(response.status).toBe(200); expect(response.body.data).toMatchObject({ id: String(profileId), userId: String(userId), contacts: { contactConsentAt: date.toISOString() } })
    lookup.mockReturnValue(query({ ...current, status: 'DRAFT' }) as never)
    expect((await request(`/admin/profiles/${profileId}`, { status: 'APPROVED', reason: '草稿测试' }, 'PATCH')).status).toBe(409)
    lookup.mockReturnValue(query({ ...current, status: 'DISABLED', disabled: true }) as never)
    expect((await request(`/admin/profiles/${profileId}`, { status: 'APPROVED', reason: '停用测试' }, 'PATCH')).status).toBe(403)
  })

  it('serves bundled demo assets using module locations and keeps assistant status independent of MongoDB', async () => {
    const response = await fetch(`${base.replace(/\/api$/, '')}/demo-assets/everyday-peach.jpg`)
    expect(response.status).toBe(200); expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect((await request('/assistant/status')).status).toBe(200)
  })
})

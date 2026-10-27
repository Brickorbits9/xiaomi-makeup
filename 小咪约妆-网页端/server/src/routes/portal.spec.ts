import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import mongoose, { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.js'
import { issueToken } from '../lib/tokens.js'
import { ArtistProfileModel, ModerationActionModel, UserModel, WorkModel, AppConfigModel } from '../models/index.js'
import { AvailabilityModel, BookingModel, ClientRecordModel, NotificationModel, ReminderGrantModel, ScheduleSlotModel } from '../models/Portal.js'
import { accountView } from './auth.js'
import { exchangeWechatPhoneCode, reminderSettings } from '../services/wechat.js'
import { legalServiceStatus } from '../services/legalConsent.js'
import { LegalConsentModel } from '../models/LegalConsent.js'
import { env } from '../config/env.js'
import { getLegalDocument, bookingCalendarDate, toBookingInstant, validateBooking } from '@makeup-tool/validation'

vi.mock('../services/wechat.js', async (original) => { const actual = await original<typeof import('../services/wechat.js')>(); return { ...actual, exchangeWechatPhoneCode: vi.fn(async () => '13812345678'), reminderSettings: vi.fn(() => actual.reminderSettings()) } })
const consumerId = new Types.ObjectId(), publisherId = new Types.ObjectId(), artistId = new Types.ObjectId(), bookingId = new Types.ObjectId()
function futureBookingWindow(at: number) {
  // Fix the business time at noon so a late-night test run cannot cross midnight.
  const day = bookingCalendarDate(new Date(at + 2 * 86400000).toISOString())
  return { start: new Date(toBookingInstant(day, '12:00')), end: new Date(toBookingInstant(day, '13:00')) }
}
const now = new Date(), { start: tomorrow, end } = futureBookingWindow(now.getTime())
let server: Server, base: string
const token = issueToken({ sub: String(consumerId), kind: 'user', role: 'CONSUMER' })
function query<T>(value: T) { const ref = { select: () => ref, sort: () => ref, limit: () => ref, session: () => ref, lean: async () => value, then: (resolve: (value: T) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve(value).then(resolve, reject) }; return ref }
function auth(role = 'CONSUMER', bound = true) { vi.spyOn(UserModel, 'findById').mockImplementation((id) => query({ _id: id, role: String(id) === String(publisherId) ? 'PUBLISHER' : role, status: 'ACTIVE', phone: '13812345678', ...(bound ? { phoneVerifiedAt: now } : {}), createdAt: now, personalProfile: { gender: 'female' }, openid: 'not-public-openid' }) as never) }
function transaction() { vi.spyOn(mongoose.connection, 'transaction').mockImplementation(async (work) => work({} as never) as never) }
const form = () => ({ consentReceiptId: 'consumer-fixture-consent', artistId: String(artistId), serviceId: 'service', consumerName: '测试用户', startAt: tomorrow.toISOString(), endAt: end.toISOString(), people: 1, location: '大学城摄影棚', notes: '已通过微信沟通', contactConfirmed: true, archiveConsent: false })
async function request(path: string, data?: unknown, method = 'GET', bearer = token) { if (data && typeof data === 'object' && (data as { status?: string }).status === 'CONFIRMED') data = { ...data, consentReceiptId: 'provider-fixture-consent' }; const response = await fetch(`${base}${path}`, { method, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(data === undefined ? {} : { 'content-type': 'application/json' }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); return { status: response.status, body: await response.json() as { success: boolean; data: Record<string, unknown> | Array<Record<string, unknown>>; error?: { code: string } } } }
beforeAll(async () => { server = createApp().listen(0, '127.0.0.1'); await new Promise<void>((resolve) => server.once('listening', resolve)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api` })
afterEach(() => { vi.restoreAllMocks(); vi.mocked(reminderSettings).mockReset(); vi.mocked(reminderSettings).mockReturnValue({ enabled: false, templateId: '' }) })
function legalReceipt(id: unknown)
{
  const document = getLegalDocument('BOOKING_SERVICE')
  return { id: String(id), scene: document.scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: legalServiceStatus().serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'web', subjectId: String(id).startsWith('provider-') ? String(publisherId) : String(consumerId), subjectType: 'account', acceptedAt: now.toISOString(), recordMode: 'server', operatorName: '测试运营主体', contact: 'test@example.test' }
}
beforeEach(() => { env.LEGAL_OPERATOR_NAME = '测试运营主体'; env.LEGAL_CONTACT = 'test@example.test'; vi.spyOn(LegalConsentModel, 'findById').mockImplementation(id => query(legalReceipt(id)) as never); vi.spyOn(LegalConsentModel, 'findOneAndUpdate').mockImplementation((filter, update) => query({ ...legalReceipt((filter as unknown as { _id: string })._id), ...(update as { $set?: object }).$set }) as never); vi.spyOn(AppConfigModel, 'findOne').mockReturnValue(query({ areas: [{ id: 'sysu-zhuhai', enabled: true }] }) as never); env.adminPhones = new Set(['13800000009']); env.adminOpenids = new Set() })
afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())) })

describe('Three-portal REST authorization and scheduling', () => {
  it.each(['2026-10-11T23:30:00+08:00', '2026-12-31T23:59:00+08:00'])('keeps the booking fixture valid when tests begin at %s', (clock) => {
    const at = Date.parse(clock), window = futureBookingWindow(at)
    expect(validateBooking({ ...form(), startAt: window.start.toISOString(), endAt: window.end.toISOString() }, at)).toEqual([])
    expect(bookingCalendarDate(window.start.toISOString())).toBe(bookingCalendarDate(window.end.toISOString()))
  })
  it('requires verified phone binding for writes and rejects role escalation into management', async () => {
    auth('PUBLISHER', false)
    expect((await request('/reservations', form(), 'POST')).body.error?.code).toBe('PHONE_BINDING_REQUIRED')
    expect((await request('/publisher/profile', {}, 'PUT')).body.error?.code).toBe('PHONE_BINDING_REQUIRED')
    expect((await request('/admin/accounts')).status).toBe(403)
    expect((await request('/auth/role', { role: 'ADMIN' }, 'POST')).status).toBe(403)
  })
  it('scopes booking and client lists to the authenticated participant and returns ISO dates', async () => {
    auth('PUBLISHER')
    const reservation = vi.spyOn(BookingModel, 'find').mockReturnValue(query([{ ...form(), _id: bookingId, consumerId, publisherUserId: publisherId, startAt: tomorrow, endAt: end, createdAt: now, updatedAt: now, requestExpiresAt: end }]) as never)
    const result = await request('/reservations?scope=consumer')
    expect(reservation.mock.calls[0]?.[0]).toEqual({ consumerId: String(consumerId) })
    expect(result.body.data).toEqual([expect.objectContaining({ id: String(bookingId), startAt: tomorrow.toISOString(), consumerId: String(consumerId) })])
    expect((result.body.data as unknown[])[0]).not.toHaveProperty('requestExpiresAt')
    const clients = vi.spyOn(ClientRecordModel, 'find').mockReturnValue(query([]) as never)
    expect((await request('/customers')).status).toBe(200)
    expect(clients.mock.calls[0]?.[0]).toEqual({ publisherUserId: String(consumerId) })
  })
  it('exposes occupied calendar intervals without customer names, phone numbers or private notes', async () => {
    auth()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query({ _id: artistId, userId: publisherId }) as never)
    vi.spyOn(AvailabilityModel, 'find').mockReturnValue(query([{ _id: new Types.ObjectId(), artistId, publisherUserId: publisherId, startAt: tomorrow, endAt: end, note: '客户私事', createdAt: now }]) as never)
    vi.spyOn(BookingModel, 'find').mockReturnValue(query([{ _id: bookingId, artistId, consumerId, consumerName: '私密名字', contactPhone: '13812345678', startAt: tomorrow, endAt: end, notes: '私密信息', createdAt: now }]) as never)
    const result = await request(`/calendar/availability?artistId=${artistId}`, undefined, 'GET', '')
    expect(result.status).toBe(200)
    expect(JSON.stringify(result.body.data)).not.toMatch(/私密|客户私事|13812345678|consumerId/)
    expect(result.body.data).toEqual([expect.objectContaining({ note: '暂不接约', publisherUserId: '' }), expect.objectContaining({ note: '已预约', publisherUserId: '' })])
  })
  it('uses unique artist/time slots as the barrier for competing booking requests and snapshots server pricing', async () => {
    auth(); transaction()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query({ _id: artistId, userId: publisherId, displayName: '测试妆造', areaIds: ['sysu-zhuhai'], serviceGenderScope: 'same_gender', services: [{ id: 'service', name: '写真妆', referencePrice: 300, priceUnit: '次', durationMinutes: 60, maxPeople: 2 }] }) as never)
    vi.spyOn(UserModel, 'updateMany').mockResolvedValue({ modifiedCount: 2 } as never)
    vi.spyOn(ArtistProfileModel, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as never)
    const occupied = new Set<string>()
    vi.spyOn(ScheduleSlotModel, 'insertMany').mockImplementation(async (documents) => { for (const value of documents as unknown as Array<{ artistId: unknown; at: Date }>) { const key = `${value.artistId}:${value.at.toISOString()}`; if (occupied.has(key)) throw Object.assign(new Error('duplicate slot'), { code: 11000 }); occupied.add(key) } return [] as never })
    const write = vi.spyOn(BookingModel, 'create').mockImplementation(async (values) => (values as unknown as object[]).map((item) => new BookingModel({ ...item, createdAt: now, updatedAt: now })) as never)
    vi.spyOn(NotificationModel, 'updateOne').mockResolvedValue({} as never)
    const results = await Promise.all([request('/reservations', { ...form(), demandSnapshot: { areaId: 'sysu-zhuhai', scene: '', style: '', people: 1, date: bookingCalendarDate(tomorrow.toISOString()), notes: '核对过的需求', identity: 'forged' }, referencePrice: 1, feeRule: { consumerRateBps: 0 }, feeEstimate: { baseAmountCents: 1 }, paymentStatus: 'PAID', contactPhone: 'attacker', publisherUserId: String(consumerId) }, 'POST'), request('/reservations', form(), 'POST')])
    expect(results.map((result) => result.status).sort()).toEqual([201, 409])
    const saved = (write.mock.calls[0]?.[0] as unknown as Array<Record<string, unknown>>)[0]
    expect(saved).toMatchObject({ referencePrice: 300, contactPhone: '13812345678', publisherUserId: publisherId })
    expect(saved?.demandSnapshot).toEqual({ areaId: 'sysu-zhuhai', scene: '', style: '', people: 1, date: bookingCalendarDate(tomorrow.toISOString()), notes: '核对过的需求' })
    expect(saved).toMatchObject({ feeRule: { consumerRateBps: 500, artistRateBps: 500 }, feeEstimate: { basis: 'REFERENCE_ONLY', breakdown: { baseAmountCents: 30000, consumerPayableCents: 31500, artistReceivableCents: 28500, platformFeeCents: 3000 } }, paymentStatus: 'NOT_ENABLED' })
    expect(ScheduleSlotModel.schema.indexes()).toContainEqual([{ artistId: 1, at: 1 }, expect.objectContaining({ unique: true })])
  })
  it('denies another participant booking changes and a client archive without customer consent', async () => {
    auth('PUBLISHER'); transaction()
    vi.spyOn(BookingModel, 'findById').mockReturnValue(query(new BookingModel({ ...form(), _id: bookingId, consumerId: new Types.ObjectId(), publisherUserId: publisherId, status: 'REQUESTED', startAt: tomorrow, endAt: end, requestExpiresAt: end })) as never)
    expect((await request(`/reservations/${bookingId}`, { status: 'CONFIRMED' }, 'PATCH')).status).toBe(404)
    vi.spyOn(BookingModel, 'findOne').mockReturnValue(query(null) as never)
    const update = vi.spyOn(ClientRecordModel, 'findOneAndUpdate').mockReturnValue(query(null) as never)
    const response = await request('/customers', { sourceBookingId: String(bookingId), name: '测试客户', phone: '', wechatId: '', preferences: '', preparationNotes: '', consentConfirmed: true }, 'PUT')
    expect(response.status).toBe(403); expect(response.body.error?.code).toBe('ARCHIVE_CONSENT_REQUIRED'); expect(update).not.toHaveBeenCalled()
  })
  it('releases occupied slots only after the consumer explicitly cancels a valid future booking', async () => {
    auth(); transaction()
    const original = new BookingModel({ ...form(), _id: bookingId, consumerId, publisherUserId: publisherId, status: 'CONFIRMED', startAt: tomorrow, endAt: end, requestExpiresAt: end, createdAt: now, updatedAt: now })
    vi.spyOn(BookingModel, 'findById').mockReturnValue(query(original) as never)
    vi.spyOn(UserModel, 'findOneAndUpdate').mockReturnValue(query({ _id: consumerId, role: 'CONSUMER', status: 'ACTIVE', phoneVerifiedAt: now }) as never)
    vi.spyOn(BookingModel, 'findOneAndUpdate').mockReturnValue(query({ ...original.toObject(), status: 'CANCELLED', statusReason: '行程调整' }) as never)
    const release = vi.spyOn(ScheduleSlotModel, 'deleteMany').mockResolvedValue({} as never)
    vi.spyOn(ReminderGrantModel, 'updateMany').mockResolvedValue({} as never)
    vi.spyOn(NotificationModel, 'updateOne').mockResolvedValue({} as never)
    const response = await request(`/reservations/${bookingId}`, { status: 'CANCELLED', reason: '行程调整' }, 'PATCH')
    expect(response.status).toBe(200); expect(response.body.data).toMatchObject({ status: 'CANCELLED' })
    expect(release.mock.calls[0]?.[0]).toEqual({ ownerId: bookingId })
  })
  it('does not let a profile owner accept bookings while operating with the consumer role', async () => {
    auth(); transaction()
    vi.spyOn(BookingModel, 'findById').mockReturnValue(query(new BookingModel({ ...form(), _id: bookingId, consumerId: publisherId, publisherUserId: consumerId, status: 'REQUESTED', startAt: tomorrow, endAt: end, requestExpiresAt: end })) as never)
    expect((await request(`/reservations/${bookingId}`, { status: 'CONFIRMED' }, 'PATCH')).status).toBe(404)
  })
  it('binds only the phone exchanged from a WeChat code and exposes a masked account', async () => {
    auth()
    const update = vi.spyOn(UserModel, 'findOneAndUpdate').mockReturnValue(query({ _id: consumerId, role: 'CONSUMER', status: 'ACTIVE', phone: '13812345678', phoneVerifiedAt: now, openid: 'secret-openid', createdAt: now }) as never)
    const result = await request('/auth/phone', { code: 'one-time-phone-code', phone: '13900000000' }, 'POST')
    expect(exchangeWechatPhoneCode).toHaveBeenCalledWith('one-time-phone-code')
    expect(update.mock.calls[0]?.[1]).toMatchObject({ $set: { phone: '13812345678' } })
    expect(result.body.data).toMatchObject({ phoneBound: true, phoneMasked: '138****5678' })
    expect(result.body.data).not.toHaveProperty('openid'); expect(result.body.data).not.toHaveProperty('phone')
  })
  it('enforces one verified phone per account and returns a clear binding conflict', async () => {
    auth()
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementation(() => { throw Object.assign(new Error('duplicate verified phone'), { code: 11000 }) })
    const result = await request('/auth/phone', { code: 'phone-already-used' }, 'POST')
    expect(result.status).toBe(409); expect(result.body.error?.code).toBe('PHONE_ALREADY_BOUND')
    expect(UserModel.schema.indexes()).toContainEqual([{ phone: 1 }, expect.objectContaining({ unique: true, partialFilterExpression: { phoneVerifiedAt: { $exists: true }, phone: { $type: 'string' } } })])
  })
  it('disables account access while preserving existing appointments and their occupied slots', async () => {
    transaction()
    const target = new UserModel({ _id: publisherId, openid: 'publisher-wechat', role: 'PUBLISHER', status: 'ACTIVE', phone: '13812345678', phoneVerifiedAt: now, createdAt: now, updatedAt: now })
    vi.spyOn(target, 'save').mockResolvedValue(target)
    vi.spyOn(UserModel, 'findById').mockImplementation((id) => query(String(id) === String(consumerId) ? { openid: 'admin-wechat', role: 'ADMIN', status: 'ACTIVE', phone: '13800000009', phoneVerifiedAt: now } : target) as never)
    vi.spyOn(ArtistProfileModel, 'findOneAndUpdate').mockReturnValue(query({ _id: artistId, userId: publisherId, status: 'DISABLED', disabled: true }) as never)
    vi.spyOn(WorkModel, 'updateMany').mockResolvedValue({} as never)
    vi.spyOn(WorkModel, 'countDocuments').mockReturnValue(query(3) as never)
    vi.spyOn(ModerationActionModel, 'create').mockResolvedValue([] as never)
    const bookings = vi.spyOn(BookingModel, 'find'), slots = vi.spyOn(ScheduleSlotModel, 'deleteMany')
    const result = await request(`/admin/accounts/${publisherId}`, { status: 'DISABLED', reason: '账号信息需核查' }, 'PATCH')
    expect(result.status).toBe(200); expect(result.body.data).toMatchObject({ status: 'DISABLED', profileId: String(artistId), workCount: 3, riskLabels: [] })
    expect(bookings).not.toHaveBeenCalled(); expect(slots).not.toHaveBeenCalled()
  })
  it('requires a live reminder template and scopes opt-out to the participants own grant', async () => {
    auth()
    vi.spyOn(BookingModel, 'findOne').mockReturnValue(query({ _id: bookingId, consumerId, publisherUserId: publisherId, startAt: tomorrow, status: 'REQUESTED' }) as never)
    const update = vi.spyOn(ReminderGrantModel, 'updateOne').mockResolvedValue({} as never)
    expect((await request('/notifications/subscribe', { bookingId: String(bookingId), accepted: false }, 'POST')).status).toBe(200)
    expect(update.mock.calls[0]?.[0]).toEqual({ bookingId: String(bookingId), userId: String(consumerId), status: 'WAITING' })
    expect((await request('/notifications/subscribe', { bookingId: String(bookingId), accepted: true }, 'POST')).status).toBe(503)
    expect(update).toHaveBeenCalledTimes(1)
  })
  it('allows renewed consent after opt-out only when the reminder has never been attempted', async () => {
    auth(); transaction(); vi.mocked(reminderSettings).mockReturnValue({ enabled: true, templateId: 'test-template' })
    vi.spyOn(BookingModel, 'findOne').mockReturnValue(query({ _id: bookingId, consumerId, publisherUserId: publisherId, startAt: tomorrow, status: 'CONFIRMED' }) as never)
    const grant = { _id: new Types.ObjectId(), bookingId, userId: consumerId, status: 'WAITING' }
    vi.spyOn(ReminderGrantModel, 'findOne').mockReturnValue(query(grant) as never)
    const write = vi.spyOn(ReminderGrantModel, 'updateOne').mockImplementation((_filter, value) => { grant.status = (value as { $set: { status: string } }).$set.status; return query({ matchedCount: 1 }) as never })
    expect((await request('/notifications/subscribe', { bookingId: String(bookingId), accepted: false }, 'POST')).status).toBe(200)
    expect(grant.status).toBe('SKIPPED')
    expect((await request('/notifications/subscribe', { bookingId: String(bookingId), accepted: true }, 'POST')).status).toBe(200)
    expect(grant.status).toBe('WAITING')
    expect(write.mock.calls[1]?.[0]).toMatchObject({ _id: grant._id, status: 'SKIPPED', attemptedAt: { $exists: false } })
  })
  it.each(['CLAIMED', 'SENT', 'FAILED', 'SKIPPED'])('never resets an already attempted %s reminder', async (status) => {
    auth(); transaction(); vi.mocked(reminderSettings).mockReturnValue({ enabled: true, templateId: 'test-template' })
    vi.spyOn(BookingModel, 'findOne').mockReturnValue(query({ _id: bookingId, consumerId, publisherUserId: publisherId, startAt: tomorrow, status: 'CONFIRMED' }) as never)
    vi.spyOn(ReminderGrantModel, 'findOne').mockReturnValue(query({ _id: new Types.ObjectId(), bookingId, userId: consumerId, status, attemptedAt: now }) as never)
    const write = vi.spyOn(ReminderGrantModel, 'updateOne'), create = vi.spyOn(ReminderGrantModel, 'create')
    const result = await request('/notifications/subscribe', { bookingId: String(bookingId), accepted: true }, 'POST')
    expect(result.status).toBe(409); expect(result.body.error?.code).toBe('REMINDER_ALREADY_ATTEMPTED')
    expect(write).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled()
  })
  it('never reveals raw identity identifiers in the management account shape', () => {
    const value = accountView({ _id: consumerId, openid: 'sensitive-openid', role: 'CONSUMER', status: 'ACTIVE', phone: '13812345678', phoneVerifiedAt: now, createdAt: now, updatedAt: now })
    expect(value).toMatchObject({ phoneBound: true, phoneMasked: '138****5678' }); expect(value).not.toHaveProperty('openid')
  })
})


function genderAccounts(consumerGender: unknown, artistGender: unknown) {
  vi.spyOn(UserModel, 'findById').mockImplementation(id => query({ _id: id, role: String(id) === String(publisherId) ? 'PUBLISHER' : 'CONSUMER', status: 'ACTIVE', phone: '13812345678', phoneVerifiedAt: now, createdAt: now, openid: 'gender-policy-user', personalProfile: { gender: String(id) === String(publisherId) ? artistGender : consumerGender } }) as never)
}
function policyArtist(scope: unknown, areaIds = ['sysu-zhuhai']) {
  return { _id: artistId, userId: publisherId, displayName: '测试化妆师', status: 'APPROVED', disabled: false, serviceGenderScope: scope, areaIds, services: [{ id: 'service', name: '写真妆', referencePrice: 300, priceUnit: '次', durationMinutes: 60, maxPeople: 2 }] }
}
describe('REST gender policies cannot be bypassed through direct requests', () => {
  it.each([
    [undefined, 'female', 'all'], ['female', undefined, 'all'], ['female', 'female', undefined],
    ['male', 'female', 'same_gender'], ['female', 'male', 'same_gender'],
  ])('blocks a new request for canonical self-reports %s/%s and scope %s', async (consumer, artist, scope) => {
    genderAccounts(consumer, artist); transaction()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(policyArtist(scope)) as never)
    const create = vi.spyOn(BookingModel, 'create')
    const result = await request('/reservations', { ...form(), gender: 'female', artistGender: 'female', serviceGenderScope: 'all' }, 'POST')
    expect(result.status).toBe(422); expect(result.body.error?.code).toBe('BOOKING_POLICY_REQUIRED'); expect(create).not.toHaveBeenCalled()
  })
  it.each([['male', 'female'], ['female', 'male']])('allows %s to request an opposite %s artist who explicitly serves all', async (consumer, artist) => {
    genderAccounts(consumer, artist); transaction()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(policyArtist('all')) as never)
    vi.spyOn(UserModel, 'updateMany').mockResolvedValue({ modifiedCount: 2 } as never)
    vi.spyOn(ArtistProfileModel, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as never)
    vi.spyOn(ScheduleSlotModel, 'insertMany').mockResolvedValue([] as never)
    vi.spyOn(BookingModel, 'create').mockImplementation(async values => (values as unknown as object[]).map(value => new BookingModel({ ...value, createdAt: now, updatedAt: now })) as never)
    vi.spyOn(NotificationModel, 'updateOne').mockResolvedValue({} as never)
    expect((await request('/reservations', form(), 'POST')).status).toBe(201)
  })
  it.each(['consumer-missing', 'artist-missing', 'scope-missing', 'opposite-same-only', 'legacy-region'])('rechecks %s before accepting an existing request', async change => {
    const consumerGender = change === 'consumer-missing' ? undefined : 'female'
    const artistGender = change === 'artist-missing' ? undefined : change === 'opposite-same-only' ? 'male' : 'female'
    genderAccounts(consumerGender, artistGender); transaction()
    vi.spyOn(BookingModel, 'findById').mockReturnValue(query(new BookingModel({ ...form(), _id: bookingId, consumerId, publisherUserId: publisherId, status: 'REQUESTED', startAt: tomorrow, endAt: end, requestExpiresAt: end, createdAt: now, updatedAt: now })) as never)
    vi.spyOn(UserModel, 'findOneAndUpdate').mockReturnValue(query({ _id: publisherId, role: 'PUBLISHER', status: 'ACTIVE', phoneVerifiedAt: now, personalProfile: { gender: artistGender } }) as never)
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(policyArtist(change === 'scope-missing' ? undefined : 'same_gender', change === 'legacy-region' ? ['gdu-town'] : ['sysu-zhuhai'])) as never)
    const write = vi.spyOn(BookingModel, 'findOneAndUpdate')
    const bearer = issueToken({ sub: String(publisherId), kind: 'user', role: 'PUBLISHER' })
    const result = await request(`/reservations/${bookingId}`, { status: 'CONFIRMED' }, 'PATCH', bearer)
    expect(result.status).toBe(422); expect(write).not.toHaveBeenCalled()
  })
})


describe('REST approved campus booking boundaries', () => {
  it.each(['sysu-zhuhai', 'scnu-gz-university-town'])('allows a new booking in %s with a legacy server configuration', async areaId => {
    genderAccounts('female', 'female'); transaction()
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(policyArtist('all', [areaId])) as never)
    vi.spyOn(UserModel, 'updateMany').mockResolvedValue({ modifiedCount: 2 } as never)
    vi.spyOn(ArtistProfileModel, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as never)
    vi.spyOn(ScheduleSlotModel, 'insertMany').mockResolvedValue([] as never)
    vi.spyOn(BookingModel, 'create').mockImplementation(async values => (values as unknown as object[]).map(value => new BookingModel({ ...value, createdAt: now, updatedAt: now })) as never)
    vi.spyOn(NotificationModel, 'updateOne').mockResolvedValue({} as never)
    expect((await request('/reservations', form(), 'POST')).status).toBe(201)
  })
  it.each(['sysu-guangzhou-south', 'sysu-guangzhou-north', 'sysu-shenzhen', 'gdu-town', 'panyu', 'haizhu', 'tianhe'])('blocks a direct new booking for %s despite a stored enabled flag', async areaId => {
    genderAccounts('female', 'female'); transaction()
    vi.spyOn(AppConfigModel, 'findOne').mockReturnValue(query({ areas: [{ id: areaId, enabled: true }] }) as never)
    vi.spyOn(ArtistProfileModel, 'findOne').mockReturnValue(query(policyArtist('all', [areaId])) as never)
    const create = vi.spyOn(BookingModel, 'create')
    const response = await request('/reservations', form(), 'POST')
    expect(response.status).toBe(422); expect(response.body.error?.code).toBe('SERVICE_AREA_UNAVAILABLE')
    expect(create).not.toHaveBeenCalled()
  })
})

import mongoose, { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { env } from '../config/env.js'
import { BookingModel, NotificationModel, ReminderGrantModel } from '../models/Portal.js'
import { UserModel } from '../models/User.js'
import { runReminderWorker } from './reminders.js'
import { sendWechatReminder } from './wechat.js'
vi.mock('./wechat.js', () => ({ reminderSettings: () => ({ enabled: true, templateId: 'test-template' }), sendWechatReminder: vi.fn(async () => true) }))
function query<T>(value: T) { let maximum = Infinity; const items = () => Array.isArray(value) ? value.slice(0, maximum) : value; const ref = { select: () => ref, sort: () => ref, limit: (count: number) => { maximum = count; return ref }, session: () => ref, lean: async () => items(), cursor: () => ({ async *[Symbol.asyncIterator]() { for (const item of Array.isArray(value) ? items() as unknown[] : []) yield item } }), then: (resolve: (value: T) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve(value).then(resolve, reject) }; return ref }
const bookingId = new Types.ObjectId(), userId = new Types.ObjectId(), artistUserId = new Types.ObjectId(), grantId = new Types.ObjectId(), now = new Date()
const booking = { _id: bookingId, consumerId: userId, publisherUserId: artistUserId, status: 'CONFIRMED', artistName: '测试妆造', serviceName: '写真妆', location: '大学城', startAt: new Date(now.getTime() + 3600000), endAt: new Date(now.getTime() + 7200000) }
const template = env.WECHAT_SUBSCRIBE_TEMPLATE_ID
afterEach(() => { env.WECHAT_SUBSCRIBE_TEMPLATE_ID = template; vi.restoreAllMocks(); vi.mocked(sendWechatReminder).mockClear() })
function setup() { env.WECHAT_SUBSCRIBE_TEMPLATE_ID = 'test-template'; vi.spyOn(mongoose.connection, 'transaction').mockImplementation(async (work) => work({} as never) as never); vi.spyOn(BookingModel, 'find').mockImplementation((filter) => query((filter as { status?: string }).status === 'CONFIRMED' ? [{ _id: bookingId }] : []) as never) }
describe('Reminder delivery ownership and deduplication', () => {
  it('queues two participant notifications once and sends no external message without a recorded grant', async () => {
    setup()
    const mark = vi.spyOn(BookingModel, 'findOneAndUpdate').mockReturnValueOnce(query(booking) as never).mockReturnValue(query(null) as never)
    const notify = vi.spyOn(NotificationModel, 'updateOne').mockResolvedValue({} as never)
    vi.spyOn(ReminderGrantModel, 'find').mockReturnValue(query([]) as never)
    await runReminderWorker(now); await runReminderWorker(now)
    expect(mark.mock.calls[0]?.[0]).toMatchObject({ reminderQueuedAt: { $exists: false } })
    expect(notify).toHaveBeenCalledTimes(2); expect(sendWechatReminder).not.toHaveBeenCalled()
  })
  it('claims an accepted grant once before sending and never sends it twice on repeated checks', async () => {
    setup()
    vi.spyOn(BookingModel, 'findOneAndUpdate').mockReturnValue(query(null) as never)
    vi.spyOn(BookingModel, 'findById').mockReturnValue(query(booking) as never)
    vi.spyOn(BookingModel, 'exists').mockReturnValue(query({ _id: bookingId }) as never)
    const grant = { _id: grantId, bookingId, userId: artistUserId, templateId: 'test-template', status: 'WAITING' }
    vi.spyOn(ReminderGrantModel, 'find').mockReturnValue(query([grant]) as never)
    const claim = vi.spyOn(ReminderGrantModel, 'findOneAndUpdate').mockReturnValueOnce(query({ ...grant, status: 'CLAIMED' }) as never).mockReturnValue(query(null) as never)
    const handled = vi.spyOn(ReminderGrantModel, 'updateOne').mockResolvedValue({} as never)
    vi.spyOn(UserModel, 'findById').mockReturnValue(query({ status: 'ACTIVE', phoneVerifiedAt: now, openid: 'wechat-user' }) as never)
    await runReminderWorker(now); await runReminderWorker(now)
    expect(claim.mock.calls[0]?.[0]).toEqual({ _id: grantId, status: 'WAITING' })
    expect(claim.mock.calls[0]?.[1]).toMatchObject({ $set: { attemptedAt: now } })
    expect(sendWechatReminder).toHaveBeenCalledTimes(1)
    expect(sendWechatReminder).toHaveBeenCalledWith('wechat-user', expect.objectContaining({ location: '大学城' }), 'pages/workspace/calendar')
    expect(handled.mock.calls[0]?.[1]).toMatchObject({ $set: { status: 'SENT' } })
  })
  it('advances beyond more than fifty expired and unconfirmed grants to deliver a later valid reminder', async () => {
    setup()
    vi.spyOn(BookingModel, 'findOneAndUpdate').mockReturnValue(query(null) as never)
    const old = Array.from({ length: 60 }, () => ({ _id: new Types.ObjectId(), bookingId: new Types.ObjectId(), userId: artistUserId, status: 'WAITING' }))
    const waiting = Array.from({ length: 60 }, () => ({ _id: new Types.ObjectId(), bookingId: new Types.ObjectId(), userId: artistUserId, status: 'WAITING' }))
    const waitingIds = new Set(waiting.map((grant) => String(grant.bookingId)))
    const valid = { _id: grantId, bookingId, userId: artistUserId, templateId: 'test-template', status: 'WAITING' }
    vi.spyOn(ReminderGrantModel, 'find').mockReturnValue(query([...old, ...waiting, valid]) as never)
    vi.spyOn(BookingModel, 'findById').mockImplementation((id) => query(String(id) === String(bookingId) ? booking : waitingIds.has(String(id)) ? { ...booking, status: 'REQUESTED', requestExpiresAt: new Date(now.getTime() + 1800000) } : { ...booking, startAt: new Date(now.getTime() - 3600000) }) as never)
    vi.spyOn(BookingModel, 'findOne').mockImplementation((filter) => query(String((filter as unknown as { _id: unknown })._id) === String(bookingId) ? booking : null) as never)
    vi.spyOn(ReminderGrantModel, 'findOneAndUpdate').mockReturnValue(query({ ...valid, status: 'CLAIMED' }) as never)
    const handled = vi.spyOn(ReminderGrantModel, 'updateOne').mockResolvedValue({} as never)
    vi.spyOn(UserModel, 'findById').mockReturnValue(query({ status: 'ACTIVE', phoneVerifiedAt: now, openid: 'wechat-user' }) as never)
    vi.spyOn(BookingModel, 'exists').mockReturnValue(query({ _id: bookingId }) as never)
    await runReminderWorker(now)
    expect(handled.mock.calls.filter((call) => (call[1] as { $set: { status: string } }).$set.status === 'SKIPPED')).toHaveLength(60)
    expect(handled.mock.calls.some((call) => waiting.some((entry) => String(entry._id) === String((call[0] as unknown as { _id: unknown })._id)))).toBe(false)
    expect(sendWechatReminder).toHaveBeenCalledTimes(1)
    expect(handled.mock.calls.at(-1)?.[1]).toMatchObject({ $set: { status: 'SENT' } })
  })
})

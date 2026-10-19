import { env } from '../config/env.js'
import { UserModel } from '../models/User.js'
import { BookingModel, ReminderGrantModel } from '../models/Portal.js'
import { bookingNotifications } from './notifications.js'
import { portalTransaction, releaseSchedule } from './schedule.js'
import { reminderSettings, sendWechatReminder } from './wechat.js'

let running = false
/** Persistent in-app reminders; external sends are claimed once before making a network call. */
export async function runReminderWorker(at = new Date()): Promise<void> {
  if (running) return
  running = true
  try {
    const expired = await BookingModel.find({ status: 'REQUESTED', requestExpiresAt: { $lte: at } }).select('_id').limit(100).lean()
    for (const entry of expired) await portalTransaction(async (session) => {
      const booking = await BookingModel.findOneAndUpdate({ _id: entry._id, status: 'REQUESTED', requestExpiresAt: { $lte: at } }, { $set: { status: 'DECLINED', statusReason: '预约在 24 小时内未确认，时段已释放' } }, { session, new: true }).lean()
      if (!booking) return
      await releaseSchedule(session, booking._id)
      await ReminderGrantModel.updateMany({ bookingId: booking._id, status: 'WAITING' }, { $set: { status: 'SKIPPED', handledAt: at } }, { session })
      await bookingNotifications(booking, 'DECLINED', session)
    })
    const upcoming = await BookingModel.find({ status: 'CONFIRMED', reminderQueuedAt: { $exists: false }, startAt: { $gt: at, $lte: new Date(at.getTime() + env.REMINDER_LEAD_HOURS * 3600000) } }).select('_id').limit(100).lean()
    for (const entry of upcoming) await portalTransaction(async (session) => {
      const booking = await BookingModel.findOneAndUpdate({ _id: entry._id, status: 'CONFIRMED', reminderQueuedAt: { $exists: false }, startAt: { $gt: at } }, { $set: { reminderQueuedAt: at } }, { session, new: true }).lean()
      if (booking) await bookingNotifications(booking, 'REMINDER', session)
    })
    if (!reminderSettings().enabled) return
    // Cursor pagination advances beyond requests still waiting for confirmation and invalid old records.
    const grants = ReminderGrantModel.find({ status: 'WAITING', dueAt: { $lte: at } }).sort({ dueAt: 1, _id: 1 }).cursor({ batchSize: 50 })
    for await (const entry of grants) {
      const booking = await BookingModel.findById(entry.bookingId).lean()
      if (booking && booking.status === 'REQUESTED' && booking.startAt.getTime() > at.getTime() && booking.requestExpiresAt.getTime() > at.getTime()) continue
      if (!booking || booking.status !== 'CONFIRMED' || booking.startAt.getTime() <= at.getTime()) {
        await ReminderGrantModel.updateOne({ _id: entry._id, status: 'WAITING' }, { $set: { status: 'SKIPPED', handledAt: at } })
        continue
      }
      const grant = await ReminderGrantModel.findOneAndUpdate({ _id: entry._id, status: 'WAITING' }, { $set: { status: 'CLAIMED', attemptedAt: at, handledAt: at } }, { new: true }).lean()
      if (!grant) continue
      const user = await UserModel.findById(grant.userId).lean()
      const eligible = user && ['ACTIVE', 'NORMAL'].includes(user.status) && user.phoneVerifiedAt && grant.templateId === env.WECHAT_SUBSCRIBE_TEMPLATE_ID
      const stillActive = eligible && await BookingModel.exists({ _id: booking._id, status: 'CONFIRMED', startAt: { $gt: new Date() } })
      let sent = false
      if (eligible && stillActive) {
        const start = new Date(booking.startAt.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
        const page = String(booking.publisherUserId) === String(grant.userId) ? 'pages/workspace/calendar' : 'pages/booking/index'
        try { sent = await sendWechatReminder(user.openid, { title: `${booking.artistName} · ${booking.serviceName}`, time: start, location: booking.location, remark: '预约即将开始，请提前确认准备事项' }, page) } catch { sent = false }
      }
      await ReminderGrantModel.updateOne({ _id: grant._id, status: 'CLAIMED' }, { $set: { status: sent ? 'SENT' : eligible && stillActive ? 'FAILED' : 'SKIPPED', handledAt: new Date() } })
    }
  } finally { running = false }
}

export function startReminderWorker(): () => void {
  const run = () => { void runReminderWorker().catch(() => console.error('预约提醒检查失败；将在下一轮重新检查。')) }
  const timer = setInterval(run, 60000); timer.unref(); run()
  return () => clearInterval(timer)
}

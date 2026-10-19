import { createHash } from 'node:crypto'
import cloud from 'wx-server-sdk'
import { BookingStatus, type Booking, type PlatformNotification } from '@makeup-tool/contracts'
import { listAll } from '../repositories/collections'
import { db, type CloudUser } from './runtime'
import { notify } from './notifications'
import { optionalDocument } from './schedule'
import { expirePendingBookings } from './bookingExpiry'

interface ReminderConfiguration { templateId: string; fields: Record<string, 'title' | 'time' | 'location' | 'remark'>; leadHours: number; miniprogramState: 'formal' | 'trial' | 'developer' }
export function reminderConfiguration(): ReminderConfiguration | undefined {
  const templateId = (process.env.WECHAT_SUBSCRIBE_TEMPLATE_ID || '').trim()
  let fields: unknown
  try { fields = JSON.parse(process.env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS || '') } catch { return undefined }
  if (!templateId || !fields || typeof fields !== 'object' || Array.isArray(fields)) return undefined
  const values = Object.entries(fields)
  if (!values.length || values.length > 10 || values.some(([key, value]) => !/^(?:thing|time)\d+$/.test(key) || !['title', 'time', 'location', 'remark'].includes(String(value)) || (/^time/.test(key) ? value !== 'time' : value === 'time'))) return undefined
  const configuredLead = Number(process.env.REMINDER_LEAD_HOURS || '24')
  const leadHours = Number.isFinite(configuredLead) && configuredLead >= 1 && configuredLead <= 72 ? configuredLead : 24
  const state = process.env.WECHAT_MINIPROGRAM_STATE
  return { templateId, fields: fields as ReminderConfiguration['fields'], leadHours, miniprogramState: state === 'developer' || state === 'trial' ? state : 'formal' }
}
interface ReminderGrant { userId: string; bookingId: string; templateId: string; remaining: number }
interface Delivery { state: 'SENDING' | 'SENT' | 'FAILED'; userId: string; bookingId: string; createdAt: string; sentAt?: string; failureCode?: string }

/** Internal worker. The function entry point checks a verified timer source or an authorised administrator. */
export async function runReminders(at = new Date()): Promise<{ reminders: number; sent: number; failed: number }> {
  const result = { reminders: 0, sent: 0, failed: 0 }
  await expirePendingBookings({}, at)
  const config = reminderConfiguration()
  const leadHours = config?.leadHours || 24
  const bookings = (await listAll<Booking>('bookings', { status: BookingStatus.CONFIRMED }, 'startAt')).filter((booking) => Date.parse(booking.startAt) > at.getTime() && Date.parse(booking.startAt) <= at.getTime() + leadHours * 3600_000)
  for (const booking of bookings) {
    for (const userId of [...new Set([booking.consumerId, booking.publisherUserId])]) {
      const noticeId = `reminder-${createHash('sha256').update(`${booking.id}|${userId}`).digest('hex')}`
      let sendOpenid = ''
      const reminderCreated = await db.runTransaction(async (transaction) => {
        const current = (await transaction.collection('bookings').doc(booking.id).get()).data as Booking
        if (current.status !== BookingStatus.CONFIRMED || current.startAt !== booking.startAt) return false
        const user = await optionalDocument<CloudUser>(transaction.collection('users').doc(userId))
        if (!user || !['ACTIVE', 'NORMAL'].includes(user.status)) return false
        const notice = transaction.collection('notifications').doc(noticeId)
        const existing = await optionalDocument<PlatformNotification>(notice)
        if (!existing) await notify(transaction, { userId, bookingId: booking.id, kind: 'REMINDER', title: `预约将在 ${leadHours} 小时内开始`, body: `${booking.artistName} · ${booking.serviceName}，请查看预约详情并确认准备事项。` }, noticeId)
        if (config && !user.openid.startsWith('web:')) {
          const grantId = createHash('sha256').update(`${booking.id}|${userId}`).digest('hex')
          const grantRef = transaction.collection('reminderGrants').doc(grantId)
          const grant = await optionalDocument<ReminderGrant>(grantRef)
          const deliveryRef = transaction.collection('reminderDeliveries').doc(noticeId)
          const delivery = await optionalDocument<Delivery>(deliveryRef)
          if (grant && grant.remaining > 0 && grant.templateId === config.templateId && !delivery) {
            await deliveryRef.set({ data: { state: 'SENDING', userId, bookingId: booking.id, createdAt: at.toISOString() } })
            sendOpenid = user.openid
          }
        }
        return !existing
      })
      if (reminderCreated) result.reminders++
      if (!config || !sendOpenid) continue
      const local = new Date(Date.parse(booking.startAt) + 8 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')
      try {
        const source = { title: `${booking.artistName} · ${booking.serviceName}`.slice(0, 20), time: local, location: booking.location.slice(0, 20), remark: '请提前确认准备事项' }
        const data = Object.fromEntries(Object.entries(config.fields).map(([key, value]) => [key, { value: source[value] }]))
        const response = await cloud.openapi.subscribeMessage.send({ touser: sendOpenid, templateId: config.templateId, page: userId === booking.publisherUserId ? 'pages/workspace/calendar' : 'pages/booking/index', miniprogramState: config.miniprogramState, lang: 'zh_CN', data })
        if ((response.errCode ?? response.errcode ?? 0) !== 0) throw new Error(`WECHAT_${response.errCode ?? response.errcode}`)
        await db.runTransaction(async (transaction) => {
          await transaction.collection('reminderDeliveries').doc(noticeId).update({ data: { state: 'SENT', sentAt: new Date().toISOString() } })
          const grantId = createHash('sha256').update(`${booking.id}|${userId}`).digest('hex')
          const grantRef = transaction.collection('reminderGrants').doc(grantId)
          const grant = await optionalDocument<ReminderGrant>(grantRef)
          if (grant) await grantRef.update({ data: { remaining: Math.max(0, grant.remaining - 1) } })
        })
        result.sent++
      } catch (error) {
        const failureCode = error instanceof Error && /^WECHAT_\d+$/.test(error.message) ? error.message : 'DELIVERY_UNCONFIRMED'
        await db.collection('reminderDeliveries').doc(noticeId).update({ data: { state: 'FAILED', failureCode } })
        result.failed++
      }
    }
  }
  return result
}

import { Types, type ClientSession } from 'mongoose'
import type { IBooking } from '../models/Portal.js'
import { NotificationModel } from '../models/Portal.js'

export async function bookingNotifications(booking: IBooking & { _id: unknown }, event: string, session: ClientSession): Promise<void> {
  const bookingId = new Types.ObjectId(String(booking._id))
  const time = booking.startAt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const statusNames: Record<string, string> = { REQUESTED: '待化妆师确认', CONFIRMED: '已确认', DECLINED: '未接单', CANCELLED: '已取消', COMPLETED: '已完成' }
  const participants = [String(booking.consumerId), String(booking.publisherUserId)]
  for (const userId of new Set(participants)) {
    const kind = event === 'REMINDER' ? 'REMINDER' : event === 'REQUESTED' && userId === String(booking.publisherUserId) ? 'BOOKING_NEW' : 'BOOKING_STATUS'
    const title = event === 'REMINDER' ? '妆造预约即将开始' : event === 'REQUESTED' ? '收到妆造预约' : '预约状态已更新'
    const body = `${booking.artistName} · ${booking.serviceName}，${time}，${event === 'REMINDER' ? '请提前确认准备事项' : statusNames[booking.status] || booking.status}${booking.statusReason ? `：${booking.statusReason}` : ''}`
    const dedupeKey = `${bookingId}:${event}:${userId}`
    await NotificationModel.updateOne({ dedupeKey }, { $setOnInsert: { userId, bookingId, kind, title, body, dedupeKey, createdAt: new Date() } }, { session, upsert: true })
  }
}

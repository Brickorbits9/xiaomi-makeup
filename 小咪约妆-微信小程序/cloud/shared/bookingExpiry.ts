import { BookingStatus, type Booking } from '@makeup-tool/contracts'
import { listAll } from '../repositories/collections'
import { db } from './runtime'
import { notify } from './notifications'
import { optionalDocument, releaseSlot } from './schedule'

export function requestDeadline(booking: Pick<Booking, 'startAt' | 'createdAt' | 'expiresAt'>): number { return booking.expiresAt ? Date.parse(booking.expiresAt) : Math.min(Date.parse(booking.createdAt) + 24 * 3600_000, Date.parse(booking.startAt)) }
/** Expiry is an internal clock decision, never a caller-controlled status transition. */
export async function expirePendingBookings(query: Record<string, unknown> = {}, at = new Date()): Promise<number> {
  const candidates = (await listAll<Booking>('bookings', { ...query, status: BookingStatus.REQUESTED }, 'startAt')).filter((booking) => requestDeadline(booking) <= at.getTime())
  let count = 0
  for (const booking of candidates) {
    const changed = await db.runTransaction(async (transaction) => {
      const ref = transaction.collection('bookings').doc(booking.id)
      const current = await optionalDocument<Booking>(ref)
      if (!current || current.status !== BookingStatus.REQUESTED || requestDeadline(current) > at.getTime()) return false
      await releaseSlot(transaction, current.artistId, current)
      await ref.update({ data: { status: BookingStatus.DECLINED, statusReason: '超时未确认，预约申请已自动关闭', updatedAt: at.toISOString() } })
      for (const userId of [...new Set([current.consumerId, current.publisherUserId])]) await notify(transaction, { userId, bookingId: current.id, kind: 'BOOKING_STATUS', title: '预约申请已超时关闭', body: '化妆师未在 24 小时内或开始前确认接约，时段已释放。如仍需服务，请先沟通后重新预约。' })
      return true
    })
    if (changed) count++
  }
  return count
}

import { createHash } from 'node:crypto'
import { ErrorCode, type Booking, type PlatformNotification, type ReminderSettings } from '@makeup-tool/contracts'
import { getById, listAll, withId } from '../../repositories/collections'
import { reminderConfiguration } from '../../shared/reminders'
import { AppError, createMain, currentUser, db, requireVerifiedIdentity, stringField } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  const user = await currentUser()
  if (action === 'list') return (await listAll<PlatformNotification>('notifications', { userId: user.id }, 'createdAt', 'desc')).map(withId)
  const configuration = reminderConfiguration()
  const settings: ReminderSettings = { enabled: Boolean(configuration), templateId: configuration?.templateId || '' }
  if (action === 'settings') return settings
  requireVerifiedIdentity(user)
  if (action === 'read') {
    const id = stringField(payload, 'id')
    const notification = await getById<PlatformNotification>('notifications', id)
    if (notification.userId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权查看这条通知')
    const readAt = notification.readAt || new Date().toISOString()
    await db.collection('notifications').doc(id).update({ data: { readAt } })
    return { ...withId(notification), readAt }
  }
  if (action === 'subscribe') {
    const booking = await getById<Booking>('bookings', stringField(payload, 'bookingId'))
    if (![booking.consumerId, booking.publisherUserId].includes(user.id)) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权订阅该预约提醒')
    if (typeof payload.accepted !== 'boolean') throw new AppError(ErrorCode.VALIDATION_ERROR, '订阅授权结果不正确')
    const id = createHash('sha256').update(`${booking.id}|${user.id}`).digest('hex')
    if (!payload.accepted) {
      const ref = db.collection('reminderGrants').doc(id)
      try { await ref.remove() } catch (error) { if (!(error instanceof Error && /document.*(?:not exist|not found)|记录不存在/i.test(error.message))) throw error }
    } else if (configuration) {
      await db.collection('reminderGrants').doc(id).set({ data: { id, userId: user.id, bookingId: booking.id, templateId: configuration.templateId, remaining: 1, acceptedAt: new Date().toISOString() } })
    }
    return settings
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '通知操作不正确')
})

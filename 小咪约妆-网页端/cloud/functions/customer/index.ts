import { createHash } from 'node:crypto'
import { BookingStatus, ErrorCode, UserRole, type ArtistProfile, type Booking, type ClientRecord } from '@makeup-tool/contracts'
import { normalizeClientRecordInput } from '@makeup-tool/validation'
import { getById, listAll, withId } from '../../repositories/collections'
import { requireEnabledProfile, requirePublisherProfile } from '../../shared/authorization'
import { AppError, createMain, db, requireVerifiedIdentity, requireRole, stringField, type CloudUser } from '../../shared/runtime'
import { newId, optionalDocument } from '../../shared/schedule'

export const main = createMain(async (action, payload) => {
  const user = await requireRole(UserRole.PUBLISHER)
  const profile = await requirePublisherProfile(user)
  if (action === 'list') return (await listAll<ClientRecord>('clientRecords', { publisherUserId: user.id }, 'updatedAt', 'desc')).map(withId)
  requireVerifiedIdentity(user)
  if (action === 'save') {
    let input
    try { input = normalizeClientRecordInput(payload) } catch (error) { throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '客户档案参数不正确') }
    const derivedId = input.sourceBookingId ? `client-booking-${createHash('sha256').update(`${user.id}|${input.sourceBookingId}`).digest('hex')}` : undefined
    if (input.id && derivedId && input.id !== derivedId) throw new AppError(ErrorCode.VALIDATION_ERROR, '预约客户档案的来源不可更改')
    const id = derivedId || input.id || newId('client')
    return db.runTransaction(async (transaction) => {
      const userRef = transaction.collection('users').doc(user._id || user.id)
      const latest = (await userRef.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '化妆师账号已变化，请重新登录')
      requireVerifiedIdentity(latest)
      requireEnabledProfile((await transaction.collection('artistProfiles').doc(profile.id).get()).data as ArtistProfile)
      const ref = transaction.collection('clientRecords').doc(id)
      const existing = await optionalDocument<ClientRecord>(ref)
      if (existing && existing.publisherUserId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权修改其他化妆师的客户档案')
      if (input.id && !existing) throw new AppError(ErrorCode.NOT_FOUND, '客户档案不存在')
      if (input.sourceBookingId) {
        const booking = (await transaction.collection('bookings').doc(input.sourceBookingId).get()).data as Booking
        if (booking.publisherUserId !== user.id || !booking.archiveConsent || ![BookingStatus.CONFIRMED, BookingStatus.COMPLETED].includes(booking.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '该预约尚未确认或未授权建立客户档案')
      } else if (existing?.sourceBookingId) throw new AppError(ErrorCode.VALIDATION_ERROR, '预约客户档案的来源不可移除')
      const updatedAt = new Date().toISOString()
      const item: ClientRecord = { ...input, id, publisherUserId: user.id, createdAt: existing?.createdAt || updatedAt, updatedAt }
      await userRef.update({ data: { contentRevision: db.command.inc(1) } })
      await ref.set({ data: item as unknown as Record<string, unknown> }); return item
    })
  }
  if (action === 'delete') {
    const id = stringField(payload, 'id'), item = await getById<ClientRecord>('clientRecords', id)
    if (item.publisherUserId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权删除其他化妆师的客户档案')
    await db.collection('clientRecords').doc(id).remove(); return { id }
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '客户档案操作不正确')
})

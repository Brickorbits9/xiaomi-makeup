import { ErrorCode, ReviewStatus, UserRole, type ArtistProfile, type AvailabilityBlock, type Booking } from '@makeup-tool/contracts'
import { isBlockingBooking, normalizeAvailabilityInput } from '@makeup-tool/validation'
import { findOne, getById, listAll, withId } from '../../repositories/collections'
import { requireEnabledProfile } from '../../shared/authorization'
import { expirePendingBookings } from '../../shared/bookingExpiry'
import { AppError, createMain, currentUser, db, requireVerifiedIdentity, stringField, type CloudUser } from '../../shared/runtime'
import { newId, releaseSlot, reserveSlot } from '../../shared/schedule'
import { getPublicAvailability } from './publicAvailability'

export const main = createMain(async (action, payload) => {
  if (action === 'publicList') return getPublicAvailability(payload)
  if (action === 'list') {
    const artistId = stringField(payload, 'artistId', false)
    if (!artistId) {
      const user = await currentUser()
      if (user.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '请进入化妆师端管理日历')
      const profile = await findOne<ArtistProfile>('artistProfiles', { userId: user.id })
      if (!profile) return []
      requireEnabledProfile(profile)
      await expirePendingBookings({ artistId: profile.id })
      return (await listAll<AvailabilityBlock>('availabilityBlocks', { artistId: profile.id }, 'startAt')).map(withId)
    }
    await expirePendingBookings({ artistId })
    const profile = await getById<ArtistProfile>('artistProfiles', artistId)
    if (profile.disabled || profile.status !== ReviewStatus.APPROVED) throw new AppError(ErrorCode.CONTENT_NOT_PUBLIC, '该化妆师暂未开放日历')
    const owner = await getById<CloudUser>('users', profile.userId)
    if (!['ACTIVE', 'NORMAL'].includes(owner.status)) throw new AppError(ErrorCode.CONTENT_NOT_PUBLIC, '该化妆师暂未开放日历')
    const [blocks, bookings] = await Promise.all([listAll<AvailabilityBlock>('availabilityBlocks', { artistId }, 'startAt'), listAll<Booking>('bookings', { artistId }, 'startAt')])
    const actual = blocks.map((block, index) => ({ id: `busy-${index}`, artistId, publisherUserId: '', startAt: block.startAt, endAt: block.endAt, note: '暂不接约', createdAt: '' }))
    const occupied: AvailabilityBlock[] = bookings.filter((booking) => isBlockingBooking(booking.status)).map((booking, index) => ({ id: `busy-${blocks.length + index}`, artistId, publisherUserId: '', startAt: booking.startAt, endAt: booking.endAt, note: '已预约', createdAt: '' }))
    return [...actual, ...occupied].sort((a, b) => a.startAt.localeCompare(b.startAt))
  }
  const user = await currentUser()
  if (user.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '请进入化妆师端管理日历')
  requireVerifiedIdentity(user)
  const found = await findOne<ArtistProfile>('artistProfiles', { userId: user.id })
  if (!found) throw new AppError(ErrorCode.PUBLISHER_REQUIRED, '请先填写化妆师资料')
  const profile = withId(found); requireEnabledProfile(profile)
  if (action === 'create') {
    await expirePendingBookings({ artistId: profile.id })
    let input
    try { input = normalizeAvailabilityInput(payload) } catch (error) { throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '日程参数不正确') }
    const id = newId('block'), createdAt = new Date().toISOString()
    const block: AvailabilityBlock = { ...input, id, artistId: profile.id, publisherUserId: user.id, createdAt }
    await db.runTransaction(async (transaction) => {
      const userRef = transaction.collection('users').doc(user._id || user.id)
      const latest = (await userRef.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '化妆师账号已变化，请重新登录')
      requireVerifiedIdentity(latest)
      const profileRef = transaction.collection('artistProfiles').doc(profile.id)
      requireEnabledProfile((await profileRef.get()).data as ArtistProfile)
      await userRef.update({ data: { reservationRevision: db.command.inc(1) } })
      await profileRef.update({ data: { reservationRevision: db.command.inc(1) } })
      await reserveSlot(transaction, profile.id, { id, startAt: input.startAt, endAt: input.endAt, kind: 'block' })
      await transaction.collection('availabilityBlocks').doc(id).set({ data: block as unknown as Record<string, unknown> })
    })
    return block
  }
  if (action === 'delete') {
    const id = stringField(payload, 'id')
    await db.runTransaction(async (transaction) => {
      const ref = transaction.collection('availabilityBlocks').doc(id)
      const block = (await ref.get()).data as AvailabilityBlock
      if (!block || block.publisherUserId !== user.id || block.artistId !== profile.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权删除这段日程')
      await releaseSlot(transaction, profile.id, block); await ref.remove()
    })
    return { id }
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '日历操作不正确')
})

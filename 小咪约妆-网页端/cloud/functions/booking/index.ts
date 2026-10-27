import { BookingStatus, ErrorCode, ReviewStatus, UserRole, type ArtistProfile, type Booking } from '@makeup-tool/contracts'
import { createBookingFeeSnapshot, assertBookingDemandContext, assertBookingTransition, isBlockingBooking, normalizeBookingInput, getGenderBookingError, getServiceAreaError } from '@makeup-tool/validation'
import { listAll, withId } from '../../repositories/collections'
import { notify } from '../../shared/notifications'
import { expirePendingBookings } from '../../shared/bookingExpiry'
import { AppError, createMain, currentUser, db, requireVerifiedIdentity, stringField, type CloudUser } from '../../shared/runtime'
import { requireLegalService, useLegalConsent } from '../../shared/legalConsent'
import { newId, releaseSlot, reserveSlot } from '../../shared/schedule'
import { recordMetric } from '../../shared/analytics'
import { hasVerifiedEmail, hasVerifiedIdentity, hasVerifiedPhone } from '../../shared/accountRole'

function validated<T>(parse: () => T): T { try { return parse() } catch (error) { throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '预约参数不正确') } }
export const main = createMain(async (action, payload) => {
  const user = await currentUser()
  if (action === 'list') {
    const scope = stringField(payload, 'scope')
    if (scope !== 'consumer' && scope !== 'artist') throw new AppError(ErrorCode.VALIDATION_ERROR, '预约列表类型不正确')
    if (scope === 'artist' && user.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '请进入化妆师端查看接约')
    await expirePendingBookings(scope === 'artist' ? { publisherUserId: user.id } : { consumerId: user.id })
    return (await listAll<Booking>('bookings', scope === 'artist' ? { publisherUserId: user.id } : { consumerId: user.id }, 'startAt', 'desc')).map(withId)
  }
  requireVerifiedIdentity(user)
  if (action === 'create') {
    requireLegalService('BOOKING_SERVICE')
    const input = validated(() => normalizeBookingInput(payload))
    await expirePendingBookings({ artistId: input.artistId })
    const createdAt = new Date().toISOString()
    const id = newId('booking')
    const result = await db.runTransaction(async (transaction) => {
      const profile = (await transaction.collection('artistProfiles').doc(input.artistId).get()).data as ArtistProfile
      if (!profile || profile.disabled || profile.status !== ReviewStatus.APPROVED) throw new AppError(ErrorCode.CONTENT_NOT_PUBLIC, '该化妆师暂未开放预约')
      const ownerRef = transaction.collection('users').doc(profile.userId)
      const owner = (await ownerRef.get()).data as CloudUser
      if (!owner || !['ACTIVE', 'NORMAL'].includes(owner.status) || !hasVerifiedIdentity(owner)) throw new AppError(ErrorCode.CONTENT_NOT_PUBLIC, '该化妆师暂未开放预约')
      if (profile.userId === user.id) throw new AppError(ErrorCode.VALIDATION_ERROR, '不能预约自己的服务')
      const consumerRef = transaction.collection('users').doc(user._id || user.id)
      const consumer = (await consumerRef.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(consumer.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用')
      requireVerifiedIdentity(consumer)
      const policyError = getGenderBookingError(consumer.personalProfile?.gender, owner.personalProfile?.gender, profile.serviceGenderScope)
      if (policyError) throw new AppError(ErrorCode.VALIDATION_ERROR, policyError)
      const config = (await transaction.collection('appConfig').doc('main').get()).data as import('@makeup-tool/contracts').AppConfig | undefined
      if (!config) throw new AppError(ErrorCode.VALIDATION_ERROR, '服务地区尚未配置')
      const areaError = getServiceAreaError(profile.areaIds, config, false); if (areaError) throw new AppError(ErrorCode.VALIDATION_ERROR, areaError)
      validated(() => assertBookingDemandContext(input.demandSnapshot, profile.areaIds, config))
      const service = profile.services.find((item) => item.id === input.serviceId)
      if (!service) throw new AppError(ErrorCode.VALIDATION_ERROR, '该服务已变化，请重新选择')
      if (service.maxPeople && input.people > service.maxPeople) throw new AppError(ErrorCode.VALIDATION_ERROR, '预约人数超出该服务的接待人数')
      if (service.durationMinutes && Date.parse(input.endAt) - Date.parse(input.startAt) < service.durationMinutes * 60_000) throw new AppError(ErrorCode.VALIDATION_ERROR, '预约时长短于该服务参考时长')
      // Write the identity/profile records too: concurrent disabling or profile withdrawal must conflict.
      await ownerRef.update({ data: { reservationRevision: db.command.inc(1) } })
      await consumerRef.update({ data: { reservationRevision: db.command.inc(1) } })
      await transaction.collection('artistProfiles').doc(input.artistId).update({ data: { reservationRevision: db.command.inc(1) } })
      await useLegalConsent(input.consentReceiptId, 'BOOKING_SERVICE', user.id, { transaction, bookingId: id })
      await reserveSlot(transaction, profile.id, { id, startAt: input.startAt, endAt: input.endAt, kind: 'booking' })
      const booking: Booking = { ...input, ...createBookingFeeSnapshot(service, input.people), id, consumerId: user.id, publisherUserId: profile.userId, artistName: profile.displayName, serviceName: service.name, referencePrice: service.referencePrice, priceUnit: service.priceUnit, contactPhone: hasVerifiedPhone(consumer) ? consumer.phone! : '', ...(hasVerifiedEmail(consumer) ? { contactEmail: consumer.email! } : {}), status: BookingStatus.REQUESTED, expiresAt: new Date(Math.min(Date.parse(createdAt) + 24 * 3600_000, Date.parse(input.startAt))).toISOString(), createdAt, updatedAt: createdAt }
      await transaction.collection('bookings').doc(id).set({ data: booking as unknown as Record<string, unknown> })
      await notify(transaction, { userId: profile.userId, bookingId: id, kind: 'BOOKING_NEW', title: '收到新的预约申请', body: `${input.consumerName} 预约了 ${service.name}，请查看时间并确认接约。` })
      await notify(transaction, { userId: user.id, bookingId: id, kind: 'BOOKING_STATUS', title: '预约申请已提交', body: `已向 ${profile.displayName} 提交预约，请等待化妆师确认。` })
      return booking
    })
    await recordMetric('booking_requested', user.id, result.id)
    return result
  }
  if (action === 'update') {
    const id = stringField(payload, 'id'), status = stringField(payload, 'status') as BookingStatus, reason = stringField(payload, 'reason', false)
    await expirePendingBookings({ id })
    if (reason.length > 200 || ([BookingStatus.DECLINED, BookingStatus.CANCELLED].includes(status) && reason.length < 2)) throw new AppError(ErrorCode.VALIDATION_ERROR, '拒绝或取消预约时请填写 2 至 200 字说明')
    const result = await db.runTransaction(async (transaction) => {
      const ref = transaction.collection('bookings').doc(id)
      const item = (await ref.get()).data as Booking
      if (!item) throw new AppError(ErrorCode.NOT_FOUND, '预约不存在')
      const actor = item.consumerId === user.id ? 'consumer' : item.publisherUserId === user.id && user.role === UserRole.PUBLISHER ? 'artist' : undefined
      if (!actor) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权操作这条预约')
      const actorRef = transaction.collection('users').doc(user._id || user.id)
      const latestActor = (await actorRef.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latestActor.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用')
      requireVerifiedIdentity(latestActor)
      if (actor === 'artist' && latestActor.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '请进入化妆师端操作接约')
      await actorRef.update({ data: { reservationRevision: db.command.inc(1) } })
      validated(() => assertBookingTransition(item, status, actor))
      if (status === BookingStatus.CONFIRMED) {
        await useLegalConsent(payload.consentReceiptId, 'BOOKING_SERVICE', user.id, { transaction, bookingId: id })
        const profileRef = transaction.collection('artistProfiles').doc(item.artistId)
        const profile = (await profileRef.get()).data as ArtistProfile
        const consumerRef = transaction.collection('users').doc(item.consumerId)
        const consumer = (await consumerRef.get()).data as CloudUser
        if (!profile || profile.userId !== item.publisherUserId || profile.disabled || profile.status !== ReviewStatus.APPROVED || !consumer || !['ACTIVE', 'NORMAL'].includes(consumer.status)) throw new AppError(ErrorCode.CONTENT_NOT_PUBLIC, '关联账号或化妆师主页状态已变化，请重新核对')
        const policyError = getGenderBookingError(consumer.personalProfile?.gender, latestActor.personalProfile?.gender, profile.serviceGenderScope)
        if (policyError) throw new AppError(ErrorCode.VALIDATION_ERROR, policyError)
        const config = (await transaction.collection('appConfig').doc('main').get()).data as import('@makeup-tool/contracts').AppConfig | undefined
        if (!config) throw new AppError(ErrorCode.VALIDATION_ERROR, '服务地区尚未配置')
        const areaError = getServiceAreaError(profile.areaIds, config, false); if (areaError) throw new AppError(ErrorCode.VALIDATION_ERROR, areaError)
        validated(() => assertBookingDemandContext(item.demandSnapshot, profile.areaIds, config))
        await consumerRef.update({ data: { reservationRevision: db.command.inc(1) } })
        await profileRef.update({ data: { reservationRevision: db.command.inc(1) } })
      }
      if (!isBlockingBooking(status)) await releaseSlot(transaction, item.artistId, item)
      const updatedAt = new Date().toISOString()
      await ref.update({ data: { status, statusReason: reason, updatedAt, ...(status === BookingStatus.CONFIRMED ? { providerConsentReceiptId: payload.consentReceiptId } : {}) } })
      const labels: Record<BookingStatus, string> = { REQUESTED: '等待确认', CONFIRMED: '预约已确认', DECLINED: '预约未被接收', CANCELLED: '预约已取消', COMPLETED: '服务已完成' }
      const recipient = actor === 'consumer' ? item.publisherUserId : item.consumerId
      await notify(transaction, { userId: recipient, bookingId: id, kind: 'BOOKING_STATUS', title: labels[status], body: `${item.artistName} · ${item.serviceName}${reason ? `。${reason}` : '，请查看预约详情。'}` })
      return { ...withId(item), status, statusReason: reason, updatedAt, ...(status === BookingStatus.CONFIRMED ? { providerConsentReceiptId: String(payload.consentReceiptId) } : {}) }
    })
    if (result.status === BookingStatus.CONFIRMED) await recordMetric('booking_confirmed', user.id, result.id)
    if (result.status === BookingStatus.COMPLETED) await recordMetric('booking_completed', user.id, result.id)
    if (result.status === BookingStatus.CANCELLED) await recordMetric('booking_cancelled', user.id, result.id)
    if (result.status === BookingStatus.DECLINED) await recordMetric('booking_declined', user.id, result.id)
    return result
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '预约操作不正确')
})

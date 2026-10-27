import { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { BookingStatus } from '@makeup-tool/contracts'
import { normalizeBookingInput, createBookingFeeSnapshot, assertBookingDemandContext, assertBookingTransition, getGenderBookingError, getServiceAreaError } from '@makeup-tool/validation'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { objectId, portalView } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requireUser, requireVerifiedWrite } from '../middleware/auth.js'
import { ArtistProfileModel, UserModel, AppConfigModel } from '../models/index.js'
import { BookingModel, ReminderGrantModel } from '../models/Portal.js'
import { requireLegalService, useLegalConsent } from '../services/legalConsent.js'
import { bookingNotifications } from '../services/notifications.js'
import { occupySchedule, portalTransaction, releaseSchedule, scheduleTimes } from '../services/schedule.js'

const router = Router(); router.use(requireUser, requireVerifiedWrite)
const bookingSchema = z.object({ artistId: z.string().min(1), serviceId: z.string().min(1).max(80), consumerName: z.string().trim().min(1).max(40), startAt: z.string().datetime({ offset: true }), endAt: z.string().datetime({ offset: true }), people: z.number().int().min(1).max(100), location: z.string().trim().min(2).max(120), notes: z.string().trim().max(500), contactConfirmed: z.literal(true), archiveConsent: z.boolean(), demandSnapshot: z.unknown().optional(), consentReceiptId: z.string().min(1).max(100).optional() })
router.get('/', asyncHandler(async (req, res) => {
  const scope = req.query.scope === 'artist' ? 'artist' : 'consumer'
  if (scope === 'artist' && req.auth!.role !== 'PUBLISHER') throw new AppError(403, 'PUBLISHER_REQUIRED', '请先开通化妆师工作台')
  const filter = scope === 'artist' ? { publisherUserId: req.auth!.subject } : { consumerId: req.auth!.subject }
  const items = await BookingModel.find(filter).sort({ startAt: -1 }).limit(500).lean()
  sendData(res, items.map(portalView))
}))
router.post('/', asyncHandler(async (req, res) => {
  requireLegalService('BOOKING_SERVICE')
  let body
  try
  {
    body = normalizeBookingInput(parse(bookingSchema, req.body))
  }
  catch (error)
  {
    throw new AppError(422, 'VALIDATION_ERROR', error instanceof Error ? error.message : '预约参数不正确')
  }
  objectId(body.artistId)
  const interval = scheduleTimes(body.startAt, body.endAt)
  const result = await portalTransaction(async (session) => {
    const profile = await ArtistProfileModel.findOne({ _id: body.artistId, status: 'APPROVED', disabled: false }).session(session).lean()
    if (!profile) throw new AppError(404, 'CONTENT_NOT_PUBLIC', '该化妆师暂时不可预约')
    const owner = await UserModel.findById(profile.userId).session(session).lean()
    if (!owner || !['ACTIVE', 'NORMAL'].includes(owner.status) || !owner.phone || !owner.phoneVerifiedAt) throw new AppError(403, 'CONTENT_NOT_PUBLIC', '该化妆师尚未完成身份绑定')
    if (String(profile.userId) === req.auth!.subject) throw new AppError(422, 'VALIDATION_ERROR', '不能预约自己的主页')
    const service = profile.services.find((item) => item.id === body.serviceId)
    if (!service) throw new AppError(422, 'VALIDATION_ERROR', '服务项目已变化，请重新选择')
    if (service.maxPeople && body.people > service.maxPeople) throw new AppError(422, 'VALIDATION_ERROR', '人数超出该服务承接范围')
    if (service.durationMinutes && interval.endAt.getTime() - interval.startAt.getTime() < service.durationMinutes * 60000) throw new AppError(422, 'VALIDATION_ERROR', '预约时段短于该服务所需时间')
    const consumer = await UserModel.findById(req.auth!.subject).session(session).lean()
    if (!consumer?.phone || !consumer.phoneVerifiedAt || !['ACTIVE', 'NORMAL'].includes(consumer.status)) throw new AppError(403, 'PHONE_BINDING_REQUIRED', '请先授权绑定微信手机号')
    const policyError = getGenderBookingError(consumer.personalProfile?.gender, owner.personalProfile?.gender, profile.serviceGenderScope)
    if (policyError) throw new AppError(422, 'BOOKING_POLICY_REQUIRED', policyError)
    const config = await AppConfigModel.findOne({ key: 'main' }).session(session).lean()
    if (!config) throw new AppError(503, 'SERVICE_UNAVAILABLE', '服务地区尚未配置')
    const areaError = getServiceAreaError(profile.areaIds, config, false); if (areaError) throw new AppError(422, 'SERVICE_AREA_UNAVAILABLE', areaError)
    try
    {
      assertBookingDemandContext(body.demandSnapshot, profile.areaIds, config)
    }
    catch (error)
    {
      throw new AppError(422, 'VALIDATION_ERROR', error instanceof Error ? error.message : '需求校区不正确')
    }
    // Conditional writes serialize booking against concurrent account disable and profile withdrawal.
    const touchedUsers = await UserModel.updateMany({ _id: { $in: [profile.userId, req.auth!.subject] }, status: { $in: ['ACTIVE', 'NORMAL'] }, phoneVerifiedAt: { $exists: true } }, { $inc: { reservationRevision: 1 } }, { session })
    if (touchedUsers.modifiedCount !== 2) throw new AppError(403, 'ACCOUNT_DISABLED', '关联账号状态已变化，请重新选择')
    const touchedProfile = await ArtistProfileModel.updateOne({ _id: profile._id, status: 'APPROVED', disabled: false }, { $inc: { reservationRevision: 1 } }, { session })
    if (touchedProfile.modifiedCount !== 1) throw new AppError(409, 'CONTENT_NOT_PUBLIC', '化妆师主页已变化，请刷新')
    const _id = new Types.ObjectId()
    await useLegalConsent(body.consentReceiptId, 'BOOKING_SERVICE', req.auth!.subject, { session, bookingId: String(_id) })
    await occupySchedule(session, profile._id, _id, 'BOOKING', interval.slots)
    const [booking] = await BookingModel.create([{ ...body, ...createBookingFeeSnapshot(service, body.people), _id, artistId: profile._id, consumerId: req.auth!.subject, publisherUserId: profile.userId, artistName: profile.displayName, serviceName: service.name, referencePrice: service.referencePrice, priceUnit: service.priceUnit, contactPhone: consumer.phone, startAt: interval.startAt, endAt: interval.endAt, status: 'REQUESTED', requestExpiresAt: new Date(Math.min(Date.now() + 24 * 3600000, interval.startAt.getTime())) }], { session })
    if (!booking) throw new AppError(500, 'INTERNAL_ERROR', '预约保存失败')
    await bookingNotifications(booking.toObject(), 'REQUESTED', session)
    return booking.toObject()
  })
  sendData(res, portalView(result), 201)
}))
router.patch('/:id', asyncHandler(async (req, res) => {
  const id = objectId(routeParam(req, 'id'))
  const body = parse(z.object({ status: z.enum(['CONFIRMED', 'DECLINED', 'CANCELLED', 'COMPLETED']), reason: z.string().trim().max(200).optional(), consentReceiptId: z.string().min(1).max(100).optional() }), req.body)
  if (['DECLINED', 'CANCELLED'].includes(body.status) && (body.reason || '').length < 2) throw new AppError(422, 'VALIDATION_ERROR', '请填写至少 2 字的取消或拒绝说明')
  const result = await portalTransaction(async (session) => {
    const booking = await BookingModel.findById(id).session(session)
    if (!booking) throw new AppError(404, 'NOT_FOUND', '预约不存在')
    const isConsumer = String(booking.consumerId) === req.auth!.subject, isPublisher = String(booking.publisherUserId) === req.auth!.subject && req.auth!.role === 'PUBLISHER'
    if (!isConsumer && !isPublisher) throw new AppError(404, 'NOT_FOUND', '预约不存在')
    const actor = await UserModel.findOneAndUpdate({ _id: req.auth!.subject, status: { $in: ['ACTIVE', 'NORMAL'] }, phoneVerifiedAt: { $exists: true }, ...(isPublisher ? { role: { $in: ['PUBLISHER', 'ARTIST'] } } : {}) }, { $inc: { reservationRevision: 1 } }, { session, new: true }).lean()
    if (!actor) throw new AppError(403, 'PERMISSION_DENIED', '当前账号身份已变化，请重新登录')
    if (booking.status === 'REQUESTED' && booking.requestExpiresAt.getTime() <= Date.now() && body.status !== 'CANCELLED') throw new AppError(409, 'BOOKING_REQUEST_EXPIRED', '预约申请已过期，请消费者重新预约')
    try { assertBookingTransition({ status: booking.status as BookingStatus, startAt: booking.startAt.toISOString(), endAt: booking.endAt.toISOString() }, body.status as BookingStatus, isPublisher ? 'artist' : 'consumer') }
    catch (error) { throw new AppError(409, 'BOOKING_STATE_CHANGED', error instanceof Error ? error.message : '预约状态已变化，请刷新') }
    if (body.status === 'CONFIRMED') {
      await useLegalConsent(body.consentReceiptId, 'BOOKING_SERVICE', req.auth!.subject, { session, bookingId: String(booking._id) })
      const profile = await ArtistProfileModel.findOne({ _id: booking.artistId, userId: booking.publisherUserId, status: 'APPROVED', disabled: false }).session(session).lean()
      const consumer = await UserModel.findById(booking.consumerId).session(session).lean()
      if (!profile || !consumer || !['ACTIVE', 'NORMAL'].includes(consumer.status)) throw new AppError(403, 'CONTENT_NOT_PUBLIC', '关联账号或化妆师主页状态已变化，请重新核对')
      const policyError = getGenderBookingError(consumer.personalProfile?.gender, actor.personalProfile?.gender, profile.serviceGenderScope)
      if (policyError) throw new AppError(422, 'BOOKING_POLICY_REQUIRED', policyError)
      const config = await AppConfigModel.findOne({ key: 'main' }).session(session).lean()
      if (!config) throw new AppError(503, 'SERVICE_UNAVAILABLE', '服务地区尚未配置')
      const areaError = getServiceAreaError(profile.areaIds, config, false); if (areaError) throw new AppError(422, 'SERVICE_AREA_UNAVAILABLE', areaError)
      try
      {
        assertBookingDemandContext(booking.demandSnapshot, profile.areaIds, config)
      }
      catch (error)
      {
        throw new AppError(422, 'VALIDATION_ERROR', error instanceof Error ? error.message : '需求校区不正确')
      }
      await UserModel.updateOne({ _id: consumer._id }, { $inc: { reservationRevision: 1 } }, { session })
      await ArtistProfileModel.updateOne({ _id: profile._id }, { $inc: { reservationRevision: 1 } }, { session })
    }
    const previous = booking.status
    const item = await BookingModel.findOneAndUpdate({ _id: id, status: previous, updatedAt: booking.updatedAt }, { $set: { status: body.status, statusReason: body.reason || '', ...(body.status === 'CONFIRMED' ? { providerConsentReceiptId: body.consentReceiptId } : {}) } }, { session, new: true }).lean()
    if (!item) throw new AppError(409, 'BOOKING_STATE_CHANGED', '预约状态已变化，请刷新')
    if (['DECLINED', 'CANCELLED', 'COMPLETED'].includes(body.status)) {
      await releaseSchedule(session, booking._id)
      await ReminderGrantModel.updateMany({ bookingId: booking._id, status: 'WAITING' }, { $set: { status: 'SKIPPED', handledAt: new Date() } }, { session })
    }
    await bookingNotifications(item, body.status, session)
    return item
  })
  sendData(res, portalView(result))
}))
export default router

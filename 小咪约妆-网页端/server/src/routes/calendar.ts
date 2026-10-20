import { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { ENABLED_CAMPUS_AREA_IDS, isEffectiveBookingBlock, normalizePublicAvailabilityQuery, publicBusyIntervals, validateAvailability } from '@makeup-tool/validation'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { objectId, portalView } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requirePublisher, requireBoundPhone } from '../middleware/auth.js'
import { ArtistProfileModel, UserModel } from '../models/index.js'
import { AvailabilityModel, BookingModel } from '../models/Portal.js'
import { occupySchedule, portalTransaction, releaseSchedule, scheduleTimes } from '../services/schedule.js'

const router = Router()
router.get('/public-availability', asyncHandler(async (req, res) =>
{
  let query
  try
  {
    query = normalizePublicAvailabilityQuery({ artistIds: typeof req.query.artistIds === 'string' ? req.query.artistIds.split(',') : [], date: req.query.date })
  }
  catch (error)
  {
    throw new AppError(422, 'VALIDATION_ERROR', error instanceof Error ? error.message : '档期查询参数不正确')
  }
  const ids = query.artistIds.map(objectId)
  const start = new Date(`${query.date}T00:00:00+08:00`)
  const end = new Date(start.getTime() + 86400_000)
  const profiles = await ArtistProfileModel.find({ _id: { $in: ids }, status: 'APPROVED', disabled: false, areaIds: { $in: [...ENABLED_CAMPUS_AREA_IDS] } }).select('_id userId').lean()
  const owners = await UserModel.find({ _id: { $in: profiles.map(profile => profile.userId) }, status: { $in: ['ACTIVE', 'NORMAL'] } }).select('_id').lean()
  const activeOwners = new Set(owners.map(owner => String(owner._id)))
  const visibleIds = profiles.filter(profile => activeOwners.has(String(profile.userId))).map(profile => profile._id)
  const [blocks, bookings] = visibleIds.length ? await Promise.all([
    AvailabilityModel.find({ artistId: { $in: visibleIds }, startAt: { $lt: end }, endAt: { $gt: start } }).select('artistId startAt endAt').lean(),
    BookingModel.find({ artistId: { $in: visibleIds }, status: { $in: ['REQUESTED', 'CONFIRMED'] }, startAt: { $lt: end }, endAt: { $gt: start } }).select('artistId startAt endAt status requestExpiresAt createdAt').lean(),
  ]) : [[], []]
  const visible = new Set(visibleIds.map(String))
  const intervals = [...blocks, ...bookings.filter(item => item.status !== 'REQUESTED' || isEffectiveBookingBlock({ status: item.status, startAt: item.startAt.toISOString(), createdAt: item.createdAt ? item.createdAt.toISOString() : '', ...(item.requestExpiresAt ? { expiresAt: item.requestExpiresAt.toISOString() } : {}) }))]
  const artists = query.artistIds.map(artistId => ({ artistId, checked: visible.has(artistId), busy: visible.has(artistId) ? publicBusyIntervals(intervals.filter(item => String(item.artistId) === artistId).map(item => ({ startAt: item.startAt.toISOString(), endAt: item.endAt.toISOString() })), query.date) : [] }))
  res.set('Cache-Control', 'no-store')
  sendData(res, { date: query.date, checkedAt: new Date().toISOString(), artists })
}))
router.get('/availability', (req, res, next) => {
  if (typeof req.query.artistId === 'string') return next()
  void requirePublisher(req, res, next)
}, asyncHandler(async (req, res) => {
  const publicId = typeof req.query.artistId === 'string' ? objectId(req.query.artistId) : undefined
  const profile = await ArtistProfileModel.findOne(publicId ? { _id: publicId, status: 'APPROVED', disabled: false } : { userId: req.auth!.subject, disabled: false }).lean()
  if (!profile) throw new AppError(404, 'NOT_FOUND', '化妆师主页不存在')
  if (publicId) {
    const owner = await UserModel.findById(profile.userId).select('status').lean()
    if (!owner || !['ACTIVE', 'NORMAL'].includes(owner.status)) throw new AppError(404, 'NOT_FOUND', '化妆师主页不存在')
  }
  const blocks = await AvailabilityModel.find({ artistId: profile._id, endAt: { $gt: new Date() } }).sort({ startAt: 1 }).limit(500).lean()
  const results = blocks.map((item, index) => publicId ? { id: `busy-${index}`, artistId: String(item.artistId), publisherUserId: '', startAt: item.startAt.toISOString(), endAt: item.endAt.toISOString(), note: '暂不接约', createdAt: '' } : portalView(item))
  if (publicId) {
    const bookings = await BookingModel.find({ artistId: profile._id, status: { $in: ['REQUESTED', 'CONFIRMED'] }, endAt: { $gt: new Date() } }).select('_id artistId startAt endAt createdAt').sort({ startAt: 1 }).limit(500).lean()
    results.push(...bookings.map((item, index) => ({ id: `busy-${blocks.length + index}`, artistId: String(item.artistId), publisherUserId: '', startAt: item.startAt.toISOString(), endAt: item.endAt.toISOString(), note: '已预约', createdAt: '' })))
  }
  sendData(res, results)
}))
router.post('/availability', requirePublisher, requireBoundPhone, asyncHandler(async (req, res) => {
  const body = parse(z.object({ startAt: z.string().datetime({ offset: true }), endAt: z.string().datetime({ offset: true }), note: z.string().trim().max(120) }), req.body)
  const errors = validateAvailability(body)
  if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!)
  const interval = scheduleTimes(body.startAt, body.endAt)
  const result = await portalTransaction(async (session) => {
    const profile = await ArtistProfileModel.findOne({ userId: req.auth!.subject, disabled: false, status: { $ne: 'DISABLED' } }).session(session).lean()
    if (!profile) throw new AppError(422, 'PUBLISHER_REQUIRED', '请先创建化妆师主页')
    const touched = await UserModel.updateOne({ _id: req.auth!.subject, status: { $in: ['ACTIVE', 'NORMAL'] }, role: { $in: ['PUBLISHER', 'ARTIST'] }, phoneVerifiedAt: { $exists: true } }, { $inc: { reservationRevision: 1 } }, { session })
    if (touched.modifiedCount !== 1) throw new AppError(403, 'ACCOUNT_DISABLED', '账号状态已变化，请重新登录')
    const _id = new Types.ObjectId()
    await occupySchedule(session, profile._id, _id, 'BLOCK', interval.slots)
    const [item] = await AvailabilityModel.create([{ ...body, _id, artistId: profile._id, publisherUserId: req.auth!.subject, startAt: interval.startAt, endAt: interval.endAt }], { session })
    if (!item) throw new AppError(500, 'INTERNAL_ERROR', '日程保存失败')
    return item.toObject()
  })
  sendData(res, portalView(result), 201)
}))
router.delete('/availability/:id', requirePublisher, requireBoundPhone, asyncHandler(async (req, res) => {
  const id = objectId(routeParam(req, 'id'))
  await portalTransaction(async (session) => {
    const item = await AvailabilityModel.findOneAndDelete({ _id: id, publisherUserId: req.auth!.subject }, { session })
    if (!item) throw new AppError(404, 'NOT_FOUND', '日程不存在')
    await releaseSchedule(session, item._id)
  })
  sendData(res, { id })
}))
export default router

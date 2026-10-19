import { Router } from 'express'
import { z } from 'zod'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { objectId, portalView } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requireUser, requireBoundPhone } from '../middleware/auth.js'
import { BookingModel, NotificationModel, ReminderGrantModel } from '../models/Portal.js'
import { reminderSettings } from '../services/wechat.js'
import { env } from '../config/env.js'
import { portalTransaction } from '../services/schedule.js'

const router = Router()
router.get('/settings', (_req, res) => sendData(res, reminderSettings()))
router.use(requireUser)
router.get('/', asyncHandler(async (req, res) => { sendData(res, (await NotificationModel.find({ userId: req.auth!.subject }).sort({ createdAt: -1 }).limit(200).lean()).map(portalView)) }))
router.post('/:id/read', requireBoundPhone, asyncHandler(async (req, res) => {
  const id = objectId(routeParam(req, 'id'))
  const item = await NotificationModel.findOneAndUpdate({ _id: id, userId: req.auth!.subject }, { $set: { readAt: new Date() } }, { new: true }).lean()
  if (!item) throw new AppError(404, 'NOT_FOUND', '通知不存在')
  sendData(res, portalView(item))
}))
router.post('/subscribe', requireBoundPhone, asyncHandler(async (req, res) => {
  const { bookingId, accepted } = parse(z.object({ bookingId: z.string().min(1), accepted: z.boolean() }), req.body)
  objectId(bookingId)
  const booking = await BookingModel.findOne({ _id: bookingId, $or: [{ consumerId: req.auth!.subject }, { publisherUserId: req.auth!.subject }], status: { $in: ['REQUESTED', 'CONFIRMED'] }, startAt: { $gt: new Date() } }).lean()
  if (!booking) throw new AppError(404, 'NOT_FOUND', '预约不存在或已结束')
  if (!accepted) {
    await ReminderGrantModel.updateOne({ bookingId, userId: req.auth!.subject, status: 'WAITING' }, { $set: { status: 'SKIPPED', handledAt: new Date() } })
    return sendData(res, { accepted: false })
  }
  if (!reminderSettings().enabled) throw new AppError(503, 'REMINDERS_NOT_CONFIGURED', '微信提醒模板尚未配置，请查看小程序内通知')
  await portalTransaction(async (session) => {
    const existing = await ReminderGrantModel.findOne({ bookingId, userId: req.auth!.subject }).session(session).lean()
    if (existing && (existing.attemptedAt || !['WAITING', 'SKIPPED'].includes(existing.status))) throw new AppError(409, 'REMINDER_ALREADY_ATTEMPTED', '该预约提醒已经尝试投递，请查看应用内通知')
    const fields = { templateId: env.WECHAT_SUBSCRIBE_TEMPLATE_ID, acceptedAt: new Date(), dueAt: new Date(booking.startAt.getTime() - env.REMINDER_LEAD_HOURS * 3600000), status: 'WAITING' as const }
    if (existing) {
      const changed = await ReminderGrantModel.updateOne({ _id: existing._id, status: existing.status, attemptedAt: { $exists: false } }, { $set: fields, $unset: { handledAt: 1 } }, { session })
      if (changed.matchedCount !== 1) throw new AppError(409, 'REMINDER_ALREADY_ATTEMPTED', '该预约提醒已经尝试投递，请查看应用内通知')
    }
    else await ReminderGrantModel.create([{ bookingId, userId: req.auth!.subject, ...fields }], { session })
  })
  sendData(res, { accepted: true })
}))
export default router

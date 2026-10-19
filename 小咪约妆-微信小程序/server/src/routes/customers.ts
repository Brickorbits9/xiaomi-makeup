import { Router } from 'express'
import { z } from 'zod'
import { validateClientRecord } from '@makeup-tool/validation'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { objectId, portalView } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requirePublisher, requireVerifiedWrite } from '../middleware/auth.js'
import { BookingModel, ClientRecordModel } from '../models/Portal.js'
import { portalTransaction } from '../services/schedule.js'

const router = Router(); router.use(requirePublisher, requireVerifiedWrite)
const schema = z.object({ id: z.string().optional(), sourceBookingId: z.string().optional(), name: z.string().trim().min(1).max(40), phone: z.string().trim().max(30), wechatId: z.string().trim().max(60), preferences: z.string().trim().max(500), preparationNotes: z.string().trim().max(500), consentConfirmed: z.literal(true) })
router.get('/', asyncHandler(async (req, res) => { sendData(res, (await ClientRecordModel.find({ publisherUserId: req.auth!.subject }).sort({ updatedAt: -1 }).limit(500).lean()).map(portalView)) }))
router.put('/', asyncHandler(async (req, res) => {
  const body = parse(schema, req.body), errors = validateClientRecord(body)
  if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!)
  if (body.id) objectId(body.id)
  if (body.sourceBookingId) objectId(body.sourceBookingId)
  const result = await portalTransaction(async (session) => {
    if (body.sourceBookingId) {
      const booking = await BookingModel.findOne({ _id: body.sourceBookingId, publisherUserId: req.auth!.subject, archiveConsent: true, status: { $in: ['CONFIRMED', 'COMPLETED'] } }).session(session).lean()
      if (!booking) throw new AppError(403, 'ARCHIVE_CONSENT_REQUIRED', '该预约尚未确认或客户未授权建立档案')
    }
    const { id: _id, ...fields } = body
    if (body.id) {
      const item = await ClientRecordModel.findOneAndUpdate({ _id: body.id, publisherUserId: req.auth!.subject }, { $set: fields }, { session, new: true, runValidators: true }).lean()
      if (!item) throw new AppError(404, 'NOT_FOUND', '客户档案不存在')
      return item
    }
    if (body.sourceBookingId) {
      const item = await ClientRecordModel.findOneAndUpdate({ publisherUserId: req.auth!.subject, sourceBookingId: body.sourceBookingId }, { $set: fields, $setOnInsert: { publisherUserId: req.auth!.subject } }, { session, upsert: true, new: true, runValidators: true }).lean()
      if (!item) throw new AppError(500, 'INTERNAL_ERROR', '客户档案保存失败')
      return item
    }
    const [item] = await ClientRecordModel.create([{ ...fields, publisherUserId: req.auth!.subject }], { session })
    if (!item) throw new AppError(500, 'INTERNAL_ERROR', '客户档案保存失败')
    return item.toObject()
  })
  sendData(res, portalView(result))
}))
router.delete('/:id', asyncHandler(async (req, res) => { const id = objectId(routeParam(req, 'id')); const item = await ClientRecordModel.findOneAndDelete({ _id: id, publisherUserId: req.auth!.subject }).lean(); if (!item) throw new AppError(404, 'NOT_FOUND', '客户档案不存在'); sendData(res, { id }) }))
export default router

import { Router } from 'express'
import { accountRole } from '../lib/accountRole.js'
import { isValidObjectId } from 'mongoose'
import { z } from 'zod'
import { validateArtistProfile, validateWork } from '@makeup-tool/validation'
import type { ArtistProfileInput, WorkInput } from '@makeup-tool/contracts'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { parse } from '../lib/validation.js'
import { serializeMvp } from '../lib/serialize.js'
import { requireAdminUser, requireVerifiedWrite } from '../middleware/auth.js'
import { ArtistProfileModel, FeedbackReportModel, ModerationActionModel, UserModel, WorkModel } from '../models/index.js'
import { portalTransaction } from '../services/schedule.js'
const router = Router(); router.use(requireAdminUser, requireVerifiedWrite)
const reviewSchema = z.object({ status: z.enum(['APPROVED', 'REJECTED', 'HIDDEN', 'DISABLED']), reason: z.string().trim().min(2).max(500) })
const reportSchema = z.object({ status: z.enum(['RESOLVED', 'IGNORED']), reason: z.string().trim().min(2).max(500) })
async function audit(adminUserId: string, action: string, targetType: string, targetId: string, reason: string) { await ModerationActionModel.create({ adminUserId, action, targetType, targetId, reason }) }
const view = serializeMvp
async function enabledOwner(userId: unknown, disabled: boolean, status: string) { const user = await UserModel.findById(userId).select('status').lean(); if (disabled || status === 'DISABLED' || !user || !['ACTIVE', 'NORMAL'].includes(user.status)) throw new AppError(403, 'PERMISSION_DENIED', '发布者账号已被停用') }
router.get('/profiles', asyncHandler(async (_req, res) => { const items = await ArtistProfileModel.find({ status: 'PENDING' }).sort({ updatedAt: 1 }).lean(); sendData(res, items.map((item) => view(item as unknown as Record<string, unknown>))) }))
router.get('/works', asyncHandler(async (_req, res) => { const items = await WorkModel.find({ status: 'PENDING' }).sort({ updatedAt: 1 }).lean(); sendData(res, items.map((item) => view(item as unknown as Record<string, unknown>))) }))
router.get('/reports', asyncHandler(async (_req, res) => { const items = await FeedbackReportModel.find({ status: 'PENDING' }).sort({ createdAt: 1 }).lean(); sendData(res, items.map((item) => view(item as unknown as Record<string, unknown>))) }))
router.get('/publishers', asyncHandler(async (_req, res) => { const items = await ArtistProfileModel.find({}).sort({ updatedAt: -1 }).lean(); sendData(res, items.map((item) => view(item as unknown as Record<string, unknown>))) }))
router.patch('/profiles/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id'); if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '资料不存在')
  const body = parse(reviewSchema.omit({ status: true }).extend({ status: z.enum(['APPROVED', 'REJECTED']) }), req.body)
  const current = await ArtistProfileModel.findById(id).lean(); if (!current) throw new AppError(404, 'NOT_FOUND', '资料不存在')
  await enabledOwner(current.userId, current.disabled, current.status)
  if (current.status !== 'PENDING') throw new AppError(409, 'VALIDATION_ERROR', '资料状态已变化，请刷新审核队列')
  if (body.status === 'APPROVED') { const errors = validateArtistProfile(view(current) as unknown as ArtistProfileInput); if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!) }
  const item = await ArtistProfileModel.findOneAndUpdate({ _id: id, status: 'PENDING', updatedAt: current.updatedAt }, { $set: { status: body.status, ...(body.status === 'REJECTED' ? { rejectReason: body.reason } : {}) }, ...(body.status === 'APPROVED' ? { $unset: { rejectReason: 1 } } : {}) }, { new: true }).lean()
  if (!item) throw new AppError(409, 'VALIDATION_ERROR', '资料状态已变化，请刷新审核队列')
  await audit(req.auth!.subject, body.status === 'APPROVED' ? 'APPROVE' : 'REJECT', 'ARTIST_PROFILE', id, body.reason); sendData(res, view(item))
}))
router.patch('/works/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id'); if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const body = parse(reviewSchema, req.body)
  const current = await WorkModel.findById(id).lean(); if (!current) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const profile = await ArtistProfileModel.findById(current.artistId).lean(); if (!profile) throw new AppError(404, 'NOT_FOUND', '发布者资料不存在')
  if (body.status !== 'DISABLED') await enabledOwner(profile.userId, profile.disabled, profile.status)
  if (current.status === 'DISABLED' || (!['HIDDEN', 'DISABLED'].includes(body.status) && current.status !== 'PENDING')) throw new AppError(409, 'VALIDATION_ERROR', '作品状态已变化，请刷新审核队列')
  if (body.status === 'APPROVED') { const errors = validateWork(view(current) as unknown as WorkInput); if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!) }
  const item = await WorkModel.findOneAndUpdate({ _id: id, status: current.status, updatedAt: current.updatedAt }, { $set: { status: body.status, ...(body.status !== 'APPROVED' ? { rejectReason: body.reason } : {}) }, ...(body.status === 'APPROVED' ? { $unset: { rejectReason: 1 } } : {}) }, { new: true }).lean()
  if (!item) throw new AppError(409, 'VALIDATION_ERROR', '作品状态已变化，请刷新审核队列')
  await audit(req.auth!.subject, body.status === 'APPROVED' ? 'APPROVE' : body.status === 'HIDDEN' ? 'HIDE' : body.status === 'DISABLED' ? 'DELETE_WORK' : 'REJECT', 'WORK', id, body.reason); sendData(res, view(item))
}))
router.patch('/reports/:id', asyncHandler(async (req, res) => { const id = routeParam(req, 'id'); if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '举报不存在'); const body = parse(reportSchema, req.body); const item = await FeedbackReportModel.findOneAndUpdate({ _id: id, status: 'PENDING' }, { $set: { status: body.status, handledReason: body.reason, handledBy: req.auth!.subject } }, { new: true }).lean(); if (!item) throw new AppError(404, 'NOT_FOUND', '举报不存在或已被处理'); await audit(req.auth!.subject, body.status === 'RESOLVED' ? 'RESOLVE_REPORT' : 'IGNORE_REPORT', 'FEEDBACK_REPORT', id, body.reason); sendData(res, view(item)) }))
router.patch('/publishers/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id'); if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '发布者不存在')
  const { reason } = parse(z.object({ reason: z.string().trim().min(2).max(300) }), req.body)
  const profile = await portalTransaction(async (session) => {
    const current = await ArtistProfileModel.findById(id).session(session).lean()
    if (!current) throw new AppError(404, 'NOT_FOUND', '发布者不存在')
    const owner = await UserModel.findById(current.userId).session(session).lean()
    if (!owner || accountRole(owner) === 'ADMIN' || String(current.userId) === req.auth!.subject) throw new AppError(403, 'PERMISSION_DENIED', '该账号需由运营负责人核查')
    await UserModel.findByIdAndUpdate(current.userId, { $set: { status: 'DISABLED', disabledReason: reason } }, { session })
    const item = await ArtistProfileModel.findByIdAndUpdate(id, { $set: { disabled: true, status: 'DISABLED', rejectReason: reason } }, { session, new: true }).lean()
    if (!item) throw new AppError(404, 'NOT_FOUND', '发布者不存在')
    await WorkModel.updateMany({ artistId: current._id, status: { $ne: 'DISABLED' } }, { $set: { status: 'HIDDEN', rejectReason: '发布账号已停用' } }, { session })
    await ModerationActionModel.create([{ adminUserId: req.auth!.subject, action: 'DISABLE_PUBLISHER', targetType: 'PUBLISHER', targetId: id, reason }], { session })
    return item
  })
  sendData(res, view(profile))
}))
export default router

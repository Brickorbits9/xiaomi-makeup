import { Router } from 'express'
import { isValidObjectId, Types, type QueryFilter } from 'mongoose'
import { z } from 'zod'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { pageResult, pagination } from '../lib/pagination.js'
import { serialize, serializeArtwork, serializeCertification, serializeComment, serializeReport } from '../lib/serialize.js'
import { parse } from '../lib/validation.js'
import { requireAdmin } from '../middleware/auth.js'
import {
  ArtistCertificationModel,
  ArtworkModel,
  AuditLogModel,
  CommentModel,
  ReportModel,
  SystemSettingModel,
  UserModel,
  type IArtistCertification,
  type IArtwork,
  type IReport,
  type IUser,
} from '../models/index.js'
import { writeAudit } from '../services/audit.js'

const router = Router()
router.use(requireAdmin)

function validId(id: string): void {
  if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '记录不存在')
}

function safeSearch(value: string): RegExp {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
}

router.get('/overview', asyncHandler(async (_req, res) => {
  const [users, pendingCertifications, pendingArtworks, pendingReports, frozenUsers] = await Promise.all([
    UserModel.countDocuments({ status: { $ne: 'DEACTIVATED' } }),
    ArtistCertificationModel.countDocuments({ status: 'PENDING' }),
    ArtworkModel.countDocuments({ status: 'PENDING', deleted: false }),
    ReportModel.countDocuments({ status: 'PENDING' }),
    UserModel.countDocuments({ status: 'FROZEN' }),
  ])
  sendData(res, { users, pendingCertifications, pendingArtworks, pendingReports, frozenUsers })
}))

router.get('/users', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IUser> = {}
  if (typeof req.query.status === 'string' && ['NORMAL', 'FROZEN', 'DEACTIVATED'].includes(req.query.status)) filter.status = req.query.status as IUser['status']
  if (typeof req.query.role === 'string' && ['CONSUMER', 'ARTIST', 'ADMIN'].includes(req.query.role)) filter.role = req.query.role as IUser['role']
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const search = safeSearch(req.query.search.trim())
    filter.$or = [{ nickname: search }, { phone: search }, { openid: search }]
  }
  const [items, total] = await Promise.all([
    UserModel.find(filter).sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    UserModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serialize), total, page, pageSize))
}))

router.get('/users/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const [user, certification, artworkCount, reportCount] = await Promise.all([
    UserModel.findById(id).lean(),
    ArtistCertificationModel.findOne({ userId: id }).lean(),
    ArtworkModel.countDocuments({ artistId: id }),
    ReportModel.countDocuments({ $or: [{ reportUser: id }, { targetType: 'PROFILE', targetId: id }] }),
  ])
  if (!user) throw new AppError(404, 'NOT_FOUND', '用户不存在')
  sendData(res, { user: serialize(user), certification: certification ? serialize(certification) : null, artworkCount, reportCount })
}))

router.patch('/users/:id/status', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.object({ status: z.enum(['NORMAL', 'FROZEN']), reason: z.string().trim().min(2).max(500) }), req.body)
  const before = await UserModel.findById(id).lean()
  if (!before || before.status === 'DEACTIVATED') throw new AppError(404, 'NOT_FOUND', '用户不存在或已注销')
  const user = await UserModel.findByIdAndUpdate(id, { $set: { status: body.status }, $unset: { deletedAt: 1 } }, { new: true }).lean()
  await writeAudit({ adminId: req.auth!.subject, action: body.status === 'FROZEN' ? 'FREEZE_USER' : 'RESTORE_USER', targetType: 'User', targetId: id, before: { status: before.status }, after: { status: body.status }, reason: body.reason })
  sendData(res, serialize(user))
}))

router.delete('/users/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.object({ reason: z.string().trim().min(2).max(500) }), req.body)
  const before = await UserModel.findById(id).lean()
  if (!before) throw new AppError(404, 'NOT_FOUND', '用户不存在')
  const user = await UserModel.findByIdAndUpdate(id, { $set: { status: 'DEACTIVATED', deletedAt: new Date() } }, { new: true }).lean()
  await writeAudit({ adminId: req.auth!.subject, action: 'DEACTIVATE_USER', targetType: 'User', targetId: id, before: { status: before.status }, after: { status: 'DEACTIVATED' }, reason: body.reason })
  sendData(res, serialize(user))
}))

router.get('/certifications', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IArtistCertification> = {}
  if (typeof req.query.status === 'string' && ['PENDING', 'APPROVED', 'REJECTED'].includes(req.query.status)) filter.status = req.query.status as IArtistCertification['status']
  const [items, total] = await Promise.all([
    ArtistCertificationModel.find(filter).populate('userId', 'nickname avatar phone role status').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    ArtistCertificationModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeCertification), total, page, pageSize))
}))

router.get('/certifications/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const application = await ArtistCertificationModel.findById(id).populate('userId', 'nickname avatar phone role status createdTime').lean()
  if (!application) throw new AppError(404, 'NOT_FOUND', '认证申请不存在')
  sendData(res, serializeCertification(application))
}))

router.patch('/certifications/:id/review', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.discriminatedUnion('status', [
    z.object({ status: z.literal('APPROVED'), reason: z.string().trim().max(500).default('资料核验通过') }),
    z.object({ status: z.literal('REJECTED'), reason: z.string().trim().min(2).max(500) }),
  ]), req.body)
  const application = await ArtistCertificationModel.findById(id)
  if (!application) throw new AppError(404, 'NOT_FOUND', '认证申请不存在')
  if (application.status !== 'PENDING') throw new AppError(409, 'ALREADY_REVIEWED', '该申请已经处理')
  const before = { status: application.status }
  application.status = body.status
  if (body.status === 'REJECTED') application.rejectReason = body.reason
  else application.set('rejectReason', undefined)
  application.reviewerId = new Types.ObjectId(req.auth!.subject)
  application.reviewedAt = new Date()
  await application.save()
  if (body.status === 'APPROVED') await UserModel.updateOne({ _id: application.userId, status: { $ne: 'DEACTIVATED' } }, { $set: { role: 'ARTIST' } })
  await writeAudit({ adminId: req.auth!.subject, action: 'REVIEW_CERTIFICATION', targetType: 'ArtistCertification', targetId: id, before, after: { status: body.status }, reason: body.reason })
  sendData(res, serializeCertification(application.toObject()))
}))

router.get('/artworks', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IArtwork> = {}
  if (typeof req.query.status === 'string' && ['PENDING', 'APPROVED', 'REJECTED'].includes(req.query.status)) filter.status = req.query.status as IArtwork['status']
  if (req.query.deleted === 'true' || req.query.deleted === 'false') filter.deleted = req.query.deleted === 'true'
  const [items, total] = await Promise.all([
    ArtworkModel.find(filter).populate('artistId', 'nickname avatar phone status').sort({ reportCount: -1, createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    ArtworkModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeArtwork), total, page, pageSize))
}))

router.patch('/artworks/:id/review', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.object({ status: z.enum(['APPROVED', 'REJECTED']), reason: z.string().trim().max(500).default('') }), req.body)
  const reason = body.reason ?? ''
  if (body.status === 'REJECTED' && reason.length < 2) throw new AppError(422, 'REASON_REQUIRED', '请填写拒绝原因')
  const before = await ArtworkModel.findById(id).lean()
  if (!before) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const artwork = await ArtworkModel.findByIdAndUpdate(id, { $set: { status: body.status, rejectReason: body.status === 'REJECTED' ? reason : '', reviewerId: req.auth!.subject, reviewedAt: new Date() } }, { new: true }).lean()
  await writeAudit({ adminId: req.auth!.subject, action: 'REVIEW_ARTWORK', targetType: 'Artwork', targetId: id, before: { status: before.status }, after: { status: body.status }, reason: reason || '审核通过' })
  sendData(res, serializeArtwork(artwork))
}))

router.patch('/artworks/:id/moderation', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.object({ deleted: z.boolean(), reason: z.string().trim().min(2).max(500) }), req.body)
  const before = await ArtworkModel.findById(id).lean()
  if (!before) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const artwork = await ArtworkModel.findByIdAndUpdate(id, { $set: { deleted: body.deleted } }, { new: true }).lean()
  await writeAudit({ adminId: req.auth!.subject, action: body.deleted ? 'DELETE_CONTENT' : 'RESTORE_CONTENT', targetType: 'Artwork', targetId: id, before: { deleted: before.deleted }, after: { deleted: body.deleted }, reason: body.reason })
  sendData(res, serializeArtwork(artwork))
}))

router.get('/content', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const type = typeof req.query.type === 'string' ? req.query.type : 'ARTWORK'
  const deleted = req.query.deleted === 'true' ? true : req.query.deleted === 'false' ? false : undefined
  if (type === 'ARTWORK') {
    const filter = deleted === undefined ? {} : { deleted }
    const [items, total] = await Promise.all([
      ArtworkModel.find(filter).populate('artistId', 'nickname avatar').sort({ reportCount: -1, createdTime: -1 }).skip(skip).limit(pageSize).lean(),
      ArtworkModel.countDocuments(filter),
    ])
    sendData(res, pageResult(items.map((item) => { const record = serializeArtwork(item); return { ...record, contentType: 'ARTWORK', owner: record.artist } }), total, page, pageSize))
    return
  }
  if (type === 'PROFILE') {
    const filter = deleted === undefined ? {} : { bioDeleted: deleted }
    const [items, total] = await Promise.all([
      ArtistCertificationModel.find(filter).populate('userId', 'nickname avatar').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
      ArtistCertificationModel.countDocuments(filter),
    ])
    sendData(res, pageResult(items.map((item) => { const record = serializeCertification(item); return { ...record, contentType: 'PROFILE', deleted: item.bioDeleted, owner: record.applicant, text: item.bio, images: [item.avatar] } }), total, page, pageSize))
    return
  }
  if (type === 'COMMENT') {
    const filter = deleted === undefined ? {} : { deleted }
    const [items, total] = await Promise.all([
      CommentModel.find(filter).populate('userId', 'nickname avatar').sort({ reportCount: -1, createdTime: -1 }).skip(skip).limit(pageSize).lean(),
      CommentModel.countDocuments(filter),
    ])
    sendData(res, pageResult(items.map((item) => { const record = serializeComment(item); return { ...record, contentType: 'COMMENT', owner: record.author, text: item.content, images: [] } }), total, page, pageSize))
    return
  }
  throw new AppError(422, 'VALIDATION_ERROR', '不支持的内容类型')
}))

router.patch('/content/:type/:id/moderation', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const type = routeParam(req, 'type').toUpperCase()
  const body = parse(z.object({ deleted: z.boolean(), reason: z.string().trim().min(2).max(500) }), req.body)
  let updated: unknown = null
  if (type === 'ARTWORK') updated = await ArtworkModel.findByIdAndUpdate(id, { $set: { deleted: body.deleted } }, { new: true }).lean()
  if (type === 'PROFILE') updated = await ArtistCertificationModel.findByIdAndUpdate(id, { $set: { bioDeleted: body.deleted } }, { new: true }).lean()
  if (type === 'COMMENT') updated = await CommentModel.findByIdAndUpdate(id, { $set: { deleted: body.deleted } }, { new: true }).lean()
  if (!updated) throw new AppError(404, 'NOT_FOUND', '内容不存在')
  await writeAudit({ adminId: req.auth!.subject, action: body.deleted ? 'DELETE_CONTENT' : 'RESTORE_CONTENT', targetType: type, targetId: id, after: { deleted: body.deleted }, reason: body.reason })
  sendData(res, serialize(updated))
}))

router.get('/reports', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IReport> = {}
  if (typeof req.query.status === 'string' && ['PENDING', 'RESOLVED', 'IGNORED'].includes(req.query.status)) filter.status = req.query.status as IReport['status']
  if (typeof req.query.targetType === 'string' && ['ARTWORK', 'PROFILE', 'COMMENT'].includes(req.query.targetType)) filter.targetType = req.query.targetType as IReport['targetType']
  const [items, total] = await Promise.all([
    ReportModel.find(filter).populate('reportUser', 'nickname avatar phone').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    ReportModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeReport), total, page, pageSize))
}))

router.patch('/reports/:id/status', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  validId(id)
  const body = parse(z.object({ status: z.enum(['RESOLVED', 'IGNORED']), note: z.string().trim().max(500).default('') }), req.body)
  const before = await ReportModel.findById(id).lean()
  if (!before) throw new AppError(404, 'NOT_FOUND', '举报不存在')
  const report = await ReportModel.findByIdAndUpdate(id, { $set: { status: body.status, handledBy: req.auth!.subject, handledAt: new Date() } }, { new: true }).lean()
  await writeAudit({ adminId: req.auth!.subject, action: 'HANDLE_REPORT', targetType: 'Report', targetId: id, before: { status: before.status }, after: { status: body.status }, reason: body.note || (body.status === 'RESOLVED' ? '已处理' : '已忽略') })
  sendData(res, serializeReport(report))
}))

router.get('/settings', asyncHandler(async (_req, res) => {
  const defaults = [
    { key: 'platform.name', value: 'Aphro', description: '平台名称' },
    { key: 'certification.enabled', value: true, description: '是否开放化妆师认证申请' },
    { key: 'artwork.autoPublish', value: false, description: '作品是否免审发布；MVP 默认关闭' },
  ]
  await Promise.all(defaults.map((item) => SystemSettingModel.updateOne({ key: item.key }, { $setOnInsert: item }, { upsert: true })))
  const settings = await SystemSettingModel.find().sort({ key: 1 }).lean()
  sendData(res, settings.map(serialize))
}))

router.patch('/settings/:key', asyncHandler(async (req, res) => {
  const key = routeParam(req, 'key')
  const body = parse(z.object({ value: z.union([z.string(), z.number(), z.boolean()]), description: z.string().trim().max(500).optional() }), req.body)
  const before = await SystemSettingModel.findOne({ key }).lean()
  const setting = await SystemSettingModel.findOneAndUpdate(
    { key },
    { $set: { ...body, updatedBy: req.auth!.subject }, $setOnInsert: { key } },
    { new: true, upsert: true, runValidators: true },
  ).lean()
  await writeAudit({ adminId: req.auth!.subject, action: 'UPDATE_SETTING', targetType: 'SystemSetting', targetId: key, before: before?.value, after: body.value, reason: '后台更新系统设置' })
  sendData(res, serialize(setting))
}))

router.get('/audit-logs', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const [items, total] = await Promise.all([
    AuditLogModel.find().populate('adminId', 'username').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    AuditLogModel.countDocuments(),
  ])
  sendData(res, pageResult(items.map(serialize), total, page, pageSize))
}))

export default router

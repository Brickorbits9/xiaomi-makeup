import { Router } from 'express'
import { isValidObjectId } from 'mongoose'
import { z } from 'zod'
import { validateArtistProfile, validateWork, isGender, getServiceAreaError } from '@makeup-tool/validation'
import type { ArtistProfileInput, WorkInput } from '@makeup-tool/contracts'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { parse } from '../lib/validation.js'
import { serializeMvp } from '../lib/serialize.js'
import { requirePublisher, requireVerifiedWrite } from '../middleware/auth.js'
import { ArtistProfileModel, WorkModel, UserModel, AppConfigModel } from '../models/index.js'

const router = Router(); router.use(requirePublisher, requireVerifiedWrite)
const imageSchema = z.string().trim().max(1000).refine((value) => !value || (/^(https?:\/\/|\/static\/demo\/)/.test(value) && !/^https?:\/\/tmp\//.test(value)), '请先上传图片，再保存资料')
const serviceSchema = z.object({ id: z.string().min(1).max(80), name: z.string().trim().max(40), description: z.string().trim().max(120), referencePrice: z.number().min(0).max(100000), priceUnit: z.string().trim().min(1).max(10), durationMinutes: z.number().int().min(1).max(1440).optional(), inclusions: z.array(z.string().trim().min(1).max(80)).max(20).optional(), supportsOnSite: z.boolean().optional(), maxPeople: z.number().int().min(1).max(1000).optional() })
const profileSchema = z.object({ serviceGenderScope: z.enum(['same_gender', 'all']), displayName: z.string().trim().max(30), avatar: imageSchema, bio: z.string().trim().max(300), areaIds: z.array(z.string().min(1).max(80)).max(10), styles: z.array(z.string().min(1).max(30)).max(10), scenes: z.array(z.string().min(1).max(30)).max(12), referencePrice: z.number().min(0).max(100000), services: z.array(serviceSchema).max(20), serviceNotes: z.string().trim().max(300), contacts: z.object({ wechatId: z.string().trim().max(30), phone: z.string().trim().max(20), showWechat: z.boolean(), showPhone: z.boolean(), contactConsentAt: z.string().datetime().optional(), contactUpdatedAt: z.string().datetime().optional() }) })
const workSchema = z.object({ id: z.string().min(1).max(100).optional(), image: imageSchema, title: z.string().trim().max(40), description: z.string().trim().max(300), tags: z.array(z.string().min(1).max(20)).max(8), style: z.string().trim().max(30), scene: z.string().trim().max(30), areaId: z.string().trim().max(80), referencePrice: z.number().min(0).max(100000), rightsConfirmed: z.boolean() })
const view = serializeMvp
async function profileView(entity: unknown, userId: string) {
  const result = view(entity); const user = await UserModel.findById(userId).lean(); const gender = user?.personalProfile?.gender
  delete result.gender
  return { ...result, ...(isGender(gender) ? { gender } : {}) }
}
async function requireProfilePolicy(areaIds: string[], userId: string) {
  const [user, config] = await Promise.all([UserModel.findById(userId).lean(), AppConfigModel.findOne({ key: 'main' }).lean()])
  if (!isGender(user?.personalProfile?.gender)) throw new AppError(422, 'PERSONAL_PROFILE_REQUIRED', '请先在个人资料中选择本人性别（男 / 女）')
  if (!config) throw new AppError(503, 'SERVICE_UNAVAILABLE', '服务地区尚未配置')
  const error = areaIds.length ? getServiceAreaError(areaIds, config) : undefined; if (error) throw new AppError(422, 'SERVICE_AREA_UNAVAILABLE', error)
}
async function ownProfile(userId: string) {
  const profile = await ArtistProfileModel.findOne({ userId })
  if (profile && (profile.disabled || profile.status === 'DISABLED')) throw new AppError(403, 'PERMISSION_DENIED', '发布者已被停用')
  return profile
}

router.get('/profile', asyncHandler(async (req, res) => { const profile = await ownProfile(req.auth!.subject); sendData(res, profile ? await profileView(profile.toObject(), req.auth!.subject) : null) }))
router.put('/profile', asyncHandler(async (req, res) => {
  await ownProfile(req.auth!.subject)
  const body = parse(profileSchema, req.body) as ArtistProfileInput
  await requireProfilePolicy(body.areaIds, req.auth!.subject)
  const profile = await ArtistProfileModel.findOneAndUpdate({ userId: req.auth!.subject }, { $set: { ...body, status: 'DRAFT' }, $unset: { rejectReason: 1 }, $setOnInsert: { disabled: false, isDemo: false } }, { upsert: true, new: true, runValidators: true }).lean()
  sendData(res, await profileView(profile, req.auth!.subject))
}))
router.post('/profile/submit', asyncHandler(async (req, res) => { const profile = await ownProfile(req.auth!.subject); if (!profile) throw new AppError(422, 'PUBLISHER_REQUIRED', '请先填写入驻资料'); const input = view(profile.toObject()) as unknown as ArtistProfileInput; const errors = validateArtistProfile(input); await requireProfilePolicy(input.areaIds, req.auth!.subject); if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!); profile.status = 'PENDING'; profile.rejectReason = undefined; await profile.save(); sendData(res, await profileView(profile.toObject(), req.auth!.subject)) }))
router.get('/works', asyncHandler(async (req, res) => { const profile = await ownProfile(req.auth!.subject); const items = profile ? await WorkModel.find({ artistId: profile._id }).sort({ updatedAt: -1 }).lean() : []; sendData(res, items.map((item) => view(item as unknown as Record<string, unknown>))) }))
router.post('/works', asyncHandler(async (req, res) => {
  const profile = await ownProfile(req.auth!.subject); if (!profile) throw new AppError(422, 'PUBLISHER_REQUIRED', '请先填写入驻资料')
  const body = parse(workSchema, req.body) as WorkInput
  const { id: _inputId, ...fields } = body
  let item
  if (body.id) { if (!isValidObjectId(body.id)) throw new AppError(404, 'NOT_FOUND', '作品不存在'); item = await WorkModel.findOneAndUpdate({ _id: body.id, artistId: profile._id }, { $set: { ...fields, status: 'DRAFT' }, $unset: { rejectReason: 1 } }, { new: true, runValidators: true }) }
  else item = await WorkModel.create({ ...fields, artistId: profile._id, status: 'DRAFT', isDemo: false })
  if (!item) throw new AppError(404, 'NOT_FOUND', '作品不存在'); sendData(res, view(item.toObject() as unknown as Record<string, unknown>), 201)
}))
router.post('/works/:id/submit', asyncHandler(async (req, res) => {
  const profile = await ownProfile(req.auth!.subject); const id = routeParam(req, 'id')
  if (!profile || !isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const item = await WorkModel.findOne({ _id: id, artistId: profile._id })
  if (!item) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const errors = validateWork(view(item.toObject()) as unknown as WorkInput)
  if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!)
  item.status = 'PENDING'; item.rejectReason = undefined; await item.save()
  sendData(res, view(item.toObject()))
}))
router.delete('/works/:id', asyncHandler(async (req, res) => { const profile = await ownProfile(req.auth!.subject); const id = routeParam(req, 'id'); if (!profile || !isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在'); const item = await WorkModel.findOneAndUpdate({ _id: id, artistId: profile._id }, { $set: { status: 'DISABLED', rejectReason: '发布者已删除' } }, { new: true }).lean(); if (!item) throw new AppError(404, 'NOT_FOUND', '作品不存在'); sendData(res, view(item as unknown as Record<string, unknown>)) }))
export default router

import { Router } from 'express'
import { z } from 'zod'
import { CampaignStatus, type AppConfig } from '@makeup-tool/contracts'
import { validateCampaign, contentRiskFlags, normalizeCampusPilotConfig, ENABLED_CAMPUS_AREA_IDS } from '@makeup-tool/validation'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { objectId, portalView } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requireAdminUser, requireVerifiedWrite } from '../middleware/auth.js'
import { AppConfigModel, ArtistProfileModel, ModerationActionModel, UserModel } from '../models/index.js'
import { CampaignModel, NotificationModel } from '../models/Portal.js'
import { portalTransaction } from '../services/schedule.js'

export const publicCampaignRoutes = Router()
publicCampaignRoutes.get('/campaigns', asyncHandler(async (_req, res) => {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  const [items, users] = await Promise.all([CampaignModel.find({ status: 'PUBLISHED', areaId: { $in: [...ENABLED_CAMPUS_AREA_IDS] }, date: { $gte: today } }).sort({ date: 1 }).limit(100).lean(), UserModel.find({ status: { $in: ['ACTIVE', 'NORMAL'] } }).select('_id').lean()])
  const artists = await ArtistProfileModel.find({ status: 'APPROVED', disabled: false, areaIds: { $in: [...ENABLED_CAMPUS_AREA_IDS] }, userId: { $in: users.map((user) => user._id) } }).select('_id').lean()
  const allowed = new Set(artists.map((artist) => String(artist._id)))
  sendData(res, items.map((item) => ({ ...portalView(item), createdBy: '', assignedArtistIds: item.assignedArtistIds.map(String).filter((id) => allowed.has(id)) })))
}))
const router = Router(); router.use(requireAdminUser, requireVerifiedWrite)
const schema = z.object({ id: z.string().optional(), title: z.string().trim().min(2).max(60), areaId: z.string().max(100), scene: z.string().max(40), date: z.string().max(10), people: z.number().int().min(1).max(10000), budgetPerPerson: z.number().min(0).max(100000).optional(), description: z.string().trim().min(5).max(1000), sponsorName: z.string().trim().max(80), isSponsored: z.boolean(), status: z.nativeEnum(CampaignStatus), assignedArtistIds: z.array(z.string()).max(100) })
router.get('/campaigns', asyncHandler(async (_req, res) => { sendData(res, (await CampaignModel.find({}).sort({ updatedAt: -1 }).limit(200).lean()).map(portalView)) }))
router.put('/campaigns', asyncHandler(async (req, res) => {
  const body = parse(schema, req.body), errors = validateCampaign(body)
  if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', errors[0]!)
  if (body.id) objectId(body.id)
  body.assignedArtistIds.forEach(objectId)
  if (body.status === CampaignStatus.PUBLISHED && contentRiskFlags([body.title, body.description, body.sponsorName].join(' ')).length) throw new AppError(422, 'CONTENT_REVIEW_REQUIRED', '活动文案含需核查的风险信息，请调整后再发布')
  const result = await portalTransaction(async (session) => {
    const config = await AppConfigModel.findOne({ key: 'main' }).session(session).lean()
    if (!config || !normalizeCampusPilotConfig(config as unknown as AppConfig).areas.some((area) => area.id === body.areaId && area.enabled) || !config.sceneTags.includes(body.scene)) throw new AppError(422, 'VALIDATION_ERROR', '请选择已启用的活动地区和场景')
    const profiles = body.assignedArtistIds.length ? await ArtistProfileModel.find({ _id: { $in: body.assignedArtistIds }, status: 'APPROVED', disabled: false, areaIds: body.areaId }).session(session).lean() : []
    if (profiles.length !== body.assignedArtistIds.length) throw new AppError(422, 'VALIDATION_ERROR', '调配对象需为该地区审核通过的化妆师')
    const owners = profiles.length ? await UserModel.find({ _id: { $in: profiles.map((profile) => profile.userId) }, status: { $in: ['ACTIVE', 'NORMAL'] }, phoneVerifiedAt: { $exists: true } }).session(session).lean() : []
    if (owners.length !== profiles.length) throw new AppError(422, 'VALIDATION_ERROR', '调配对象存在停用或未完成绑定的账号')
    const previous = body.id ? await CampaignModel.findById(body.id).session(session).lean() : null
    if (body.id && !previous) throw new AppError(404, 'NOT_FOUND', '活动不存在')
    const { id, ...fields } = body
    const item = id ? await CampaignModel.findByIdAndUpdate(id, { $set: fields }, { session, new: true, runValidators: true }) : (await CampaignModel.create([{ ...fields, createdBy: req.auth!.subject }], { session }))[0]
    if (!item) throw new AppError(500, 'INTERNAL_ERROR', '活动保存失败')
    if (body.status === CampaignStatus.PUBLISHED) for (const profile of profiles) {
      if (previous?.status === 'PUBLISHED' && previous.assignedArtistIds.some((artistId) => String(artistId) === String(profile._id))) continue
      const dedupeKey = `campaign:${item._id}:${profile.userId}`
      await NotificationModel.updateOne({ dedupeKey }, { $setOnInsert: { userId: profile.userId, campaignId: item._id, kind: 'CAMPAIGN', title: '收到活动合作意向', body: `${body.title} · ${body.date}，预计 ${body.people} 人。团队已将你列为拟调配资源，请联系团队确认承接；尚未占用日程。`, dedupeKey, createdAt: new Date() } }, { session, upsert: true })
    }
    await ModerationActionModel.create([{ adminUserId: req.auth!.subject, action: 'SAVE_CAMPAIGN', targetType: 'CAMPAIGN', targetId: String(item._id), reason: `活动状态：${body.status}；拟调配 ${body.assignedArtistIds.length} 位` }], { session })
    return item.toObject()
  })
  sendData(res, portalView(result))
}))
export default router

import { Router } from 'express'
import { toPublicContact, isGender, normalizeCampusPilotConfig } from '@makeup-tool/validation'
import type { AppConfig, ArtistProfile, PublicCatalog } from '@makeup-tool/contracts'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { AppConfigModel, ArtistProfileModel, UserModel, WorkModel } from '../models/index.js'
import { serializeMvp } from '../lib/serialize.js'

const router = Router()
function iso(value: unknown) { return value instanceof Date ? value.toISOString() : value }
function publicProfile(entity: Record<string, unknown>): ArtistProfile {
  const contacts = (entity.contacts ?? {}) as Record<string, unknown>
  const safeContacts = {
    wechatId: String(contacts.wechatId || ''), phone: String(contacts.phone || ''), showWechat: Boolean(contacts.showWechat), showPhone: Boolean(contacts.showPhone),
    ...(contacts.contactConsentAt ? { contactConsentAt: String(iso(contacts.contactConsentAt)) } : {}), ...(contacts.contactUpdatedAt ? { contactUpdatedAt: String(iso(contacts.contactUpdatedAt)) } : {}),
  }
  const profile = { ...entity, id: String(entity._id), userId: String(entity.userId), contacts: safeContacts, createdAt: String(iso(entity.createdAt)), updatedAt: String(iso(entity.updatedAt)) } as unknown as ArtistProfile
  delete (profile as unknown as Record<string, unknown>)._id
  delete (profile as unknown as Record<string, unknown>).rejectReason
  delete (profile as unknown as Record<string, unknown>).reservationRevision
  return { ...profile, publicContact: toPublicContact(profile), contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false } }
}
function publicWork(entity: Record<string, unknown>) { const result = serializeMvp(entity); delete result.rejectReason; return result }

export async function getPublicCatalog(filters: { areaId?: string; style?: string; scene?: string } = {}): Promise<PublicCatalog> {
  const activeUsers = await UserModel.find({ status: { $in: ['ACTIVE', 'NORMAL'] } }).select('_id personalProfile.gender').lean()
  const [config, profileDocs] = await Promise.all([AppConfigModel.findOne({ key: 'main' }).lean(), ArtistProfileModel.find({ status: 'APPROVED', disabled: false, userId: { $in: activeUsers.map((user) => user._id) } }).sort({ updatedAt: -1 }).lean()])
  if (!config) throw new AppError(503, 'NOT_FOUND', '服务目录尚未初始化，请联系维护者')
  const genderByOwner = new Map(activeUsers.map(user => [String(user._id), user.personalProfile?.gender]))
  const campusConfig = normalizeCampusPilotConfig({ ...config, id: config.key, updatedAt: config.updatedAt.toISOString() } as unknown as AppConfig)
  const enabledAreaIds = new Set(campusConfig.areas.filter(area => area.enabled).map(area => area.id))
  const campusProfileDocs = profileDocs.filter(profile => profile.areaIds.some(id => enabledAreaIds.has(id)))
  const profiles = campusProfileDocs.map((item) => { const gender = genderByOwner.get(String(item.userId)); const profile = publicProfile(item as unknown as Record<string, unknown>); delete profile.gender; return { ...profile, ...(isGender(gender) ? { gender } : {}) } })
  const artistIds = campusProfileDocs.map((item) => item._id)
  const workFilter: Record<string, unknown> = { status: 'APPROVED', rightsConfirmed: true, artistId: { $in: artistIds }, areaId: { $in: [...enabledAreaIds] } }
  if (filters.areaId) workFilter.areaId = { $in: enabledAreaIds.has(filters.areaId) ? [filters.areaId] : [] }
  if (filters.style) workFilter.style = filters.style
  if (filters.scene) workFilter.scene = filters.scene
  const works = (await WorkModel.find(workFilter).sort({ createdAt: -1 }).lean()).map((item) => publicWork(item as unknown as Record<string, unknown>))
  const configResult = { ...campusConfig } as Record<string, unknown>; delete configResult._id; delete configResult.key
  return { config: configResult, artists: profiles, works } as unknown as PublicCatalog
}
router.get('/catalog', asyncHandler(async (req, res) => {
  sendData(res, await getPublicCatalog({ ...(typeof req.query.areaId === 'string' ? { areaId: req.query.areaId } : {}), ...(typeof req.query.style === 'string' ? { style: req.query.style } : {}), ...(typeof req.query.scene === 'string' ? { scene: req.query.scene } : {}) }))
}))
export default router

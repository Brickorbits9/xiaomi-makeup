import { CampaignStatus, ErrorCode, ReviewStatus, type AppConfig, type ArtistProfile, type Campaign, type PublicCatalog, type Work } from '@makeup-tool/contracts'
import { toPublicContact, isGender, normalizeCampusPilotConfig, isEnabledCampusArea } from '@makeup-tool/validation'
import { listAll, withId } from '../../repositories/collections'
import { AppError, createMain, db, type CloudUser } from '../../shared/runtime'
export async function getPublicCatalog(): Promise<PublicCatalog> {
  const configResult = await db.collection('appConfig').doc('main').get(); const config = configResult.data as AppConfig | undefined; if (!config) throw new AppError(ErrorCode.NOT_FOUND, '服务目录尚未初始化，请联系维护者')
  const [profileDocs, users] = await Promise.all([
    listAll<ArtistProfile & { _id?: string }>('artistProfiles', { status: ReviewStatus.APPROVED, disabled: false }, 'updatedAt', 'desc'),
    listAll<CloudUser>('users', {}),
  ])
  const activeIds = new Set(users.filter((user) => ['ACTIVE', 'NORMAL'].includes(user.status)).map((user) => user.id || user._id))
  const campusConfig = normalizeCampusPilotConfig(withId(config))
  const enabledAreaIds = new Set(campusConfig.areas.filter(area => area.enabled).map(area => area.id))
  const profiles = profileDocs.map(withId).filter((profile) => activeIds.has(profile.userId) && profile.areaIds.some(id => enabledAreaIds.has(id)))
  const genderByOwner = new Map(users.map(user => [user.id || user._id, user.personalProfile?.gender]))
  const publicProfiles = profiles.map((profile) => { const { rejectReason: _reason, gender: _storedGender, ...data } = profile; const gender = genderByOwner.get(profile.userId); return { ...data, ...(isGender(gender) ? { gender } : {}), publicContact: toPublicContact(profile), contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false } } })
  const allowedIds = new Set(profiles.map((profile) => profile.id)); const works = (await listAll<Work & { _id?: string }>('works', { status: ReviewStatus.APPROVED, rightsConfirmed: true }, 'createdAt', 'desc')).map(withId).filter((work) => allowedIds.has(work.artistId) && enabledAreaIds.has(work.areaId)).map((work) => { const { rejectReason: _reason, ...data } = work; return data })
  return { config: campusConfig, artists: publicProfiles, works }
}
export const main = createMain(async (action): Promise<PublicCatalog | Campaign[]> => {
  if (action === 'getCampaigns') {
    const [campaigns, catalog] = await Promise.all([listAll<Campaign>('campaigns', { status: CampaignStatus.PUBLISHED }, 'date'), getPublicCatalog()])
    const allowed = new Set(catalog.artists.map((artist) => artist.id))
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
    return campaigns.map(withId).filter((campaign) => campaign.date >= today && isEnabledCampusArea(campaign.areaId)).map((campaign) => ({ ...campaign, createdBy: '', assignedArtistIds: campaign.assignedArtistIds.filter((id) => allowed.has(id)) }))
  }
  if (action !== 'getCatalog') throw new AppError(ErrorCode.VALIDATION_ERROR, '公开目录操作不正确')
  return getPublicCatalog()
})

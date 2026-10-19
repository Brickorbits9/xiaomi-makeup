import { ErrorCode, ReviewStatus, UserRole, type ArtistProfile, type Work } from '@makeup-tool/contracts'
import { contentRiskFlags, validateArtistProfile, validateWork, isGender, getServiceAreaError } from '@makeup-tool/validation'
import { findOne, listAll, withId } from '../../repositories/collections'
import { requireEnabledProfile } from '../../shared/authorization'
import { profileInput, validateSubmission, workInput } from '../../shared/inputs'
import { AppError, createMain, db, requireVerifiedIdentity, requireRole, stringField, type CloudUser } from '../../shared/runtime'
import { optionalDocument } from '../../shared/schedule'
import { assertOwnedImage } from '../../shared/media'
const now = () => new Date().toISOString()
export const main = createMain(async (action, payload) => {
  const user = await requireRole(UserRole.PUBLISHER)
  const found = await findOne<ArtistProfile & { _id?: string }>('artistProfiles', { userId: user.id })
  const profile = found ? withId(found) : undefined
  if (profile) { delete profile.gender; if (isGender(user.personalProfile?.gender)) profile.gender = user.personalProfile.gender }
  if (profile) requireEnabledProfile(profile)
  if (action === 'getProfile') return profile ?? null
  if (action === 'listWorks') return profile ? (await listAll<Work & { _id?: string }>('works', { artistId: profile.id }, 'updatedAt', 'desc')).map(withId) : []
  requireVerifiedIdentity(user)
  async function write(collection: string, id: string, data: Record<string, unknown>, mode: 'set' | 'update' = 'update', expected?: { status: string; updatedAt: string }) {
    await db.runTransaction(async (transaction) => {
      const userRef = transaction.collection('users').doc(user._id || user.id)
      const latest = (await userRef.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.role !== UserRole.PUBLISHER) throw new AppError(ErrorCode.PERMISSION_DENIED, '化妆师账号已变化，请重新登录')
      requireVerifiedIdentity(latest)
      if (collection === 'artistProfiles') {
        if (!isGender(latest.personalProfile?.gender)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请先在个人资料中选择本人性别（男 / 女）')
        const config = (await transaction.collection('appConfig').doc('main').get()).data as import('@makeup-tool/contracts').AppConfig | undefined
        if (!config) throw new AppError(ErrorCode.VALIDATION_ERROR, '服务地区尚未配置')
        const areaIds = (data.areaIds ?? profile?.areaIds ?? []) as string[]
        const error = areaIds.length ? getServiceAreaError(areaIds, config) : undefined
        if (error) throw new AppError(ErrorCode.VALIDATION_ERROR, error)
        data.gender = latest.personalProfile.gender
      }
      const profileRef = transaction.collection('artistProfiles').doc(found?._id || profile?.id || `artist-${user.id}`)
      const current = await optionalDocument<ArtistProfile>(profileRef)
      if (current) requireEnabledProfile(current)
      const targetRef = transaction.collection(collection).doc(id)
      if (expected) {
        const target = (await targetRef.get()).data as { status?: string; updatedAt?: string }
        if (!target || target.status !== expected.status || target.updatedAt !== expected.updatedAt) throw new AppError(ErrorCode.VALIDATION_ERROR, '内容已变化，请刷新后重新提交审核')
      }
      await userRef.update({ data: { contentRevision: db.command.inc(1) } })
      if (current && collection !== 'artistProfiles') await profileRef.update({ data: { contentRevision: db.command.inc(1) } })
      await targetRef[mode]({ data })
    })
  }
  if (action === 'saveProfile') {
    const input = profileInput(payload)
    await assertOwnedImage(user, input.avatar, profile ? [profile.avatar] : [])
    const id = profile?.id || `artist-${user.id}`
    const data: ArtistProfile = { ...input, ...(isGender(user.personalProfile?.gender) ? { gender: user.personalProfile.gender } : {}), id, userId: user.id, ...(profile?.rating === undefined ? {} : { rating: profile.rating }), status: ReviewStatus.DRAFT, disabled: false, isDemo: profile?.isDemo ?? false, createdAt: profile?.createdAt || now(), updatedAt: now() }
    await write('artistProfiles', found?._id || id, { ...data, riskFlags: contentRiskFlags(`${input.displayName} ${input.bio} ${input.serviceNotes} ${input.services.map((service) => `${service.name} ${service.description}`).join(' ')}`) }, 'set'); return data
  }
  if (!profile) throw new AppError(ErrorCode.PUBLISHER_REQUIRED, '请先填写入驻资料')
  if (action === 'submitProfile') {
    validateSubmission(validateArtistProfile(profile)); const updatedAt = now()
    await write('artistProfiles', found?._id || profile.id, { status: ReviewStatus.PENDING, rejectReason: '', updatedAt }, 'update', profile); return { ...profile, status: ReviewStatus.PENDING, rejectReason: undefined, updatedAt }
  }
  if (action === 'saveWork') {
    const input = workInput(payload)
    const existing = input.id ? await findOne<Work & { _id?: string }>('works', { id: input.id, artistId: profile.id }) : undefined
    if (input.id && !existing) throw new AppError(ErrorCode.NOT_FOUND, '作品不存在')
    await assertOwnedImage(user, input.image, existing ? [existing.image] : [])
    const id = input.id || `work-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const data: Work = { ...input, id, artistId: profile.id, favoriteCount: existing?.favoriteCount ?? 0, status: ReviewStatus.DRAFT, isDemo: existing?.isDemo ?? false, createdAt: existing?.createdAt || now(), updatedAt: now() }
    await write('works', existing?._id || id, { ...data, riskFlags: contentRiskFlags(`${input.title} ${input.description} ${input.tags.join(' ')}`) }, 'set'); return data
  }
  if (!['submitWork', 'deleteWork'].includes(action)) throw new AppError(ErrorCode.VALIDATION_ERROR, '发布者操作不正确')
  const workId = stringField(payload, 'id'); const work = await findOne<Work & { _id?: string }>('works', { id: workId, artistId: profile.id }); if (!work) throw new AppError(ErrorCode.NOT_FOUND, '作品不存在')
  const updatedAt = now()
  if (action === 'submitWork') { validateSubmission(validateWork(work)); await write('works', work._id || work.id, { status: ReviewStatus.PENDING, rejectReason: '', updatedAt }, 'update', work); return { ...withId(work), status: ReviewStatus.PENDING, rejectReason: undefined, updatedAt } }
  await write('works', work._id || work.id, { status: ReviewStatus.DISABLED, rejectReason: '发布者已删除', updatedAt }); return { ...withId(work), status: ReviewStatus.DISABLED, rejectReason: '发布者已删除', updatedAt }
})

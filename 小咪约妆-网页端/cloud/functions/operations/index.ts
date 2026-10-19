import { AccountStatus, CampaignStatus, ErrorCode, ReviewStatus, UserRole, type AppConfig, type ArtistProfile, type Campaign, type ManagedAccount, type Work } from '@makeup-tool/contracts'
import { contentRiskFlags, normalizeCampaignInput, normalizeCampusPilotConfig } from '@makeup-tool/validation'
import { getById, listAll, withId } from '../../repositories/collections'
import { notify } from '../../shared/notifications'
import { AppError, audit, createMain, db, requireVerifiedIdentity, requireRole, sessionUser, stringField, type CloudUser } from '../../shared/runtime'
import { newId } from '../../shared/schedule'
import { accountRole, hasVerifiedIdentity } from '../../shared/accountRole'

async function accountRows(): Promise<ManagedAccount[]> {
    const [users, profiles, works] = await Promise.all([listAll<CloudUser>('users', {}, 'createdAt', 'desc'), listAll<ArtistProfile>('artistProfiles', {}), listAll<Work>('works', {})])
    return users.map(withId).map((user): ManagedAccount => {
      const profile = profiles.map(withId).find((item) => item.userId === user.id)
      const posts = profile ? works.map(withId).filter((item) => item.artistId === profile.id && item.status !== ReviewStatus.DISABLED) : []
      const riskLabels: string[] = []
      if (!hasVerifiedIdentity(user)) riskLabels.push('未验证账号')
      if (user.role === UserRole.PUBLISHER && !profile) riskLabels.push('未建立化妆师主页')
      if (user.role === UserRole.PUBLISHER && profile && !posts.length) riskLabels.push('暂无作品')
      if (Date.parse(user.lastLoginAt || user.createdAt) < Date.now() - 90 * 86400_000) riskLabels.push('90天未登录')
      const flags = contentRiskFlags([profile?.displayName, profile?.bio, profile?.serviceNotes, ...posts.map((work) => `${work.title} ${work.description}`)].join(' '))
      for (const flag of flags) riskLabels.push({ sexual: '内容涉性线索', gambling: '涉赌线索', drugs: '涉毒线索', redirect: '站外引流线索', fraud: '诈骗线索' }[flag])
      return { ...sessionUser(user), status: ['ACTIVE', 'NORMAL'].includes(user.status) ? AccountStatus.ACTIVE : AccountStatus.DISABLED, ...(profile ? { profileId: profile.id, displayName: profile.displayName } : user.personalProfile?.nickname ? { displayName: user.personalProfile.nickname } : {}), workCount: posts.length, riskLabels, ...(user.disabledReason ? { disabledReason: user.disabledReason } : {}) }
    })
}
export const main = createMain(async (action, payload) => {
  const admin = await requireRole(UserRole.ADMIN)
  if (action === 'accounts') return accountRows()
  if (action === 'campaigns') return (await listAll<Campaign>('campaigns', {}, 'updatedAt', 'desc')).map(withId)
  requireVerifiedIdentity(admin)
  if (action === 'updateAccount') {
    const id = stringField(payload, 'id'), status = stringField(payload, 'status') as AccountStatus, reason = stringField(payload, 'reason')
    if (![AccountStatus.ACTIVE, AccountStatus.DISABLED].includes(status) || reason.length < 2 || reason.length > 500) throw new AppError(ErrorCode.VALIDATION_ERROR, '账号状态或处理说明不正确')
    const user = await getById<CloudUser>('users', id)
    if (accountRole(user) === UserRole.ADMIN || id === admin.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '管理团队账号需由维护者处理')
    const profile = (await listAll<ArtistProfile>('artistProfiles', { userId: id }))[0]
    const updatedAt = new Date().toISOString()
    await db.runTransaction(async (transaction) => {
      await transaction.collection('users').doc(id).update({ data: { status, disabledReason: status === AccountStatus.DISABLED ? reason : '' } })
      if (profile) await transaction.collection('artistProfiles').doc(profile.id).update({ data: { disabled: status === AccountStatus.DISABLED, status: status === AccountStatus.DISABLED ? ReviewStatus.DISABLED : ReviewStatus.DRAFT, rejectReason: status === AccountStatus.DISABLED ? reason : '', updatedAt } })
    })
    await audit(admin.id, status === AccountStatus.DISABLED ? 'DISABLE_ACCOUNT' : 'RESTORE_ACCOUNT', 'ACCOUNT', id, reason)
    const updated = (await accountRows()).find((account) => account.id === id)
    if (!updated) throw new AppError(ErrorCode.NOT_FOUND, '账号不存在')
    return updated
  }
  if (action === 'saveCampaign') {
    let input
    try { input = normalizeCampaignInput(payload) } catch (error) { throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '活动参数不正确') }
    if (input.status === CampaignStatus.PUBLISHED && contentRiskFlags(`${input.title} ${input.description} ${input.sponsorName}`).length) throw new AppError(ErrorCode.VALIDATION_ERROR, '活动含待核查的违规或引流线索，请修改后发布')
    const config = normalizeCampusPilotConfig(await getById<AppConfig>('appConfig', 'main'))
    if (!config.areas.some((area) => area.id === input.areaId && area.enabled) || !config.sceneTags.includes(input.scene)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请选择已开放的活动地区和场景')
    const existing = input.id ? await getById<Campaign>('campaigns', input.id) : undefined
    const profiles = await Promise.all(input.assignedArtistIds.map((id) => getById<ArtistProfile>('artistProfiles', id)))
    for (const profile of profiles) {
      const owner = await getById<CloudUser>('users', profile.userId)
      if (profile.status !== ReviewStatus.APPROVED || profile.disabled || !['ACTIVE', 'NORMAL'].includes(owner.status) || !hasVerifiedIdentity(owner)) throw new AppError(ErrorCode.VALIDATION_ERROR, '只能调配审核通过且账号正常的化妆师')
      if (!profile.areaIds.includes(input.areaId)) throw new AppError(ErrorCode.VALIDATION_ERROR, '调配化妆师的服务地区与活动地区不符')
    }
    const id = input.id || newId('campaign'), updatedAt = new Date().toISOString()
    const campaign: Campaign = { ...input, id, createdBy: existing?.createdBy || admin.id, createdAt: existing?.createdAt || updatedAt, updatedAt }
    await db.runTransaction(async (transaction) => {
      await transaction.collection('campaigns').doc(id).set({ data: campaign as unknown as Record<string, unknown> })
      if (input.status === CampaignStatus.PUBLISHED) for (const profile of profiles) {
        if (existing?.status === CampaignStatus.PUBLISHED && existing.assignedArtistIds.includes(profile.id)) continue
        await notify(transaction, { userId: profile.userId, campaignId: id, kind: 'CAMPAIGN', title: '收到活动资源调配邀请', body: `${input.title} · ${input.date}，请与管理团队确认接待人数和排期。` })
      }
    })
    await audit(admin.id, 'SAVE_CAMPAIGN', 'CAMPAIGN', id, input.status === CampaignStatus.PUBLISHED ? '发布活动及资源调配' : '更新活动')
    return campaign
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '运营管理操作不正确')
})

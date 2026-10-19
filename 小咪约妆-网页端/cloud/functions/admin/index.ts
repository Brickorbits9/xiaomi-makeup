import { ErrorCode, FeedbackStatus, ReviewStatus, UserRole, type ArtistProfile, type FeedbackReport, type Work } from '@makeup-tool/contracts'
import { validateArtistProfile, validateWork } from '@makeup-tool/validation'
import { getById, listAll, updateUnchanged, withId } from '../../repositories/collections'
import { requireEnabledProfile } from '../../shared/authorization'
import { profileInput, validateSubmission, workInput } from '../../shared/inputs'
import { AppError, audit, createMain, db, requireVerifiedIdentity, requireRole, stringField, type CloudUser } from '../../shared/runtime'
async function enabledOwner(profile: ArtistProfile) {
  requireEnabledProfile(profile)
  const user = await getById<CloudUser>('users', profile.userId)
  if (!['ACTIVE', 'NORMAL'].includes(user.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '发布者账号已被停用')
}
export const main = createMain(async (action, payload) => {
  const admin = await requireRole(UserRole.ADMIN)
  if (action === 'list') {
    const target = stringField(payload, 'target')
    if (target === 'profiles') return (await listAll<ArtistProfile>('artistProfiles', { status: ReviewStatus.PENDING }, 'updatedAt')).map(withId)
    if (target === 'works') return (await listAll<Work>('works', { status: ReviewStatus.PENDING }, 'updatedAt')).map(withId)
    if (target === 'reports') return (await listAll<FeedbackReport>('feedbackReports', { status: FeedbackStatus.PENDING }, 'createdAt')).map(withId)
    if (target === 'publishers') return (await listAll<ArtistProfile>('artistProfiles', {}, 'updatedAt', 'desc')).map(withId)
    throw new AppError(ErrorCode.VALIDATION_ERROR, '审核队列类型不正确')
  }
  if (action !== 'moderate') throw new AppError(ErrorCode.VALIDATION_ERROR, '管理员操作不正确')
  requireVerifiedIdentity(admin)
  const target = stringField(payload, 'target'); const id = stringField(payload, 'id'); const reason = stringField(payload, 'reason')
  if (reason.length < 2 || reason.length > 500 || id.length > 100) throw new AppError(ErrorCode.VALIDATION_ERROR, '请填写 2 至 500 个字符的处理说明')
  if (target === 'profiles') {
    const status = stringField(payload, 'status') as ReviewStatus
    if (![ReviewStatus.APPROVED, ReviewStatus.REJECTED].includes(status)) throw new AppError(ErrorCode.VALIDATION_ERROR, '资料审核状态不正确')
    const item = await getById<ArtistProfile & { _id?: string }>('artistProfiles', id)
    await enabledOwner(item)
    if (item.status !== ReviewStatus.PENDING) throw new AppError(ErrorCode.VALIDATION_ERROR, '资料状态已变化，请刷新审核队列')
    if (status === ReviewStatus.APPROVED) validateSubmission(validateArtistProfile(profileInput(item)))
    const updatedAt = new Date().toISOString()
    await updateUnchanged('artistProfiles', id, item, { status, rejectReason: status === ReviewStatus.REJECTED ? reason : '', updatedAt })
    await audit(admin.id, status === ReviewStatus.APPROVED ? 'APPROVE' : 'REJECT', 'ARTIST_PROFILE', id, reason)
    return { ...withId(item), status, rejectReason: status === ReviewStatus.REJECTED ? reason : undefined, updatedAt }
  }
  if (target === 'works') {
    const status = stringField(payload, 'status') as ReviewStatus
    if (![ReviewStatus.APPROVED, ReviewStatus.REJECTED, ReviewStatus.HIDDEN, ReviewStatus.DISABLED].includes(status)) throw new AppError(ErrorCode.VALIDATION_ERROR, '作品审核状态不正确')
    const item = await getById<Work & { _id?: string }>('works', id)
    if (status === ReviewStatus.APPROVED) await enabledOwner(await getById<ArtistProfile>('artistProfiles', item.artistId))
    if (![ReviewStatus.HIDDEN, ReviewStatus.DISABLED].includes(status) && item.status !== ReviewStatus.PENDING) throw new AppError(ErrorCode.VALIDATION_ERROR, '作品状态已变化，请刷新审核队列')
    if (item.status === ReviewStatus.DISABLED) throw new AppError(ErrorCode.VALIDATION_ERROR, '作品已被删除')
    if (status === ReviewStatus.APPROVED) validateSubmission(validateWork(workInput(item)))
    const updatedAt = new Date().toISOString()
    await updateUnchanged('works', id, item, { status, rejectReason: status === ReviewStatus.APPROVED ? '' : reason, updatedAt })
    await audit(admin.id, status === ReviewStatus.APPROVED ? 'APPROVE' : status === ReviewStatus.DISABLED ? 'DELETE_WORK' : status === ReviewStatus.HIDDEN ? 'HIDE' : 'REJECT', 'WORK', id, reason)
    return { ...withId(item), status, rejectReason: status === ReviewStatus.APPROVED ? undefined : reason, updatedAt }
  }
  if (target === 'reports') {
    const status = stringField(payload, 'status') as FeedbackStatus
    if (![FeedbackStatus.RESOLVED, FeedbackStatus.IGNORED].includes(status)) throw new AppError(ErrorCode.VALIDATION_ERROR, '举报状态不正确')
    const item = await getById<FeedbackReport & { _id?: string }>('feedbackReports', id)
    if (item.status !== FeedbackStatus.PENDING) throw new AppError(ErrorCode.VALIDATION_ERROR, '举报已处理，请刷新审核队列')
    const updatedAt = new Date().toISOString()
    await updateUnchanged('feedbackReports', id, item, { status, handledReason: reason, handledBy: admin.id, updatedAt })
    await audit(admin.id, status === FeedbackStatus.RESOLVED ? 'RESOLVE_REPORT' : 'IGNORE_REPORT', 'FEEDBACK_REPORT', id, reason)
    return { ...withId(item), status, handledReason: reason, updatedAt }
  }
  if (target === 'publishers') {
    const profile = await getById<ArtistProfile & { _id?: string }>('artistProfiles', id)
    const updatedAt = new Date().toISOString()
    await db.runTransaction(async (transaction) => {
      await transaction.collection('users').doc(profile.userId).update({ data: { status: 'DISABLED', disabledReason: reason } })
      await transaction.collection('artistProfiles').doc(id).update({ data: { disabled: true, status: ReviewStatus.DISABLED, rejectReason: reason, updatedAt } })
    })
    await audit(admin.id, 'DISABLE_PUBLISHER', 'PUBLISHER', id, reason)
    return { ...withId(profile), status: ReviewStatus.DISABLED, disabled: true, rejectReason: reason, updatedAt }
  }
  throw new AppError(ErrorCode.VALIDATION_ERROR, '审核对象不正确')
})

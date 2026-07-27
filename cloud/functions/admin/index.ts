import { ContentReviewStatus, ErrorCode, UserRole, VerificationStatus } from '@aphro/contracts'
import { getById, list } from '../../repositories/collections'
import { AppError, audit, createMain, db, requireRole, stringField } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  const admin = await requireRole(UserRole.ADMIN)
  if (action === 'listReviewQueue') {
    const [verifications, posts, services] = await Promise.all([
      list('verificationApplications', { status: VerificationStatus.PENDING }, 50),
      list('posts', { reviewStatus: ContentReviewStatus.PENDING }, 50),
      list('services', { status: ContentReviewStatus.PENDING }, 50),
    ])
    return { verifications, posts, services }
  }
  if (action === 'moderateContent') {
    const targetType = stringField(payload, 'targetType'); const targetId = stringField(payload, 'targetId'); const approve = payload.approve === true; const reason = stringField(payload, 'reason')
    if (!['post', 'service'].includes(targetType)) throw new AppError(ErrorCode.VALIDATION_ERROR, '审核对象不支持')
    const collection = targetType === 'post' ? 'posts' : 'services'; const before = await getById(collection, targetId)
    const field = targetType === 'post' ? 'reviewStatus' : 'status'; const status = approve ? ContentReviewStatus.APPROVED : ContentReviewStatus.REJECTED
    await db.collection(collection).doc(targetId).update({ data: { [field]: status, reviewReason: reason, updatedAt: new Date().toISOString() } })
    await audit(admin.id, 'MODERATE_CONTENT', targetType, targetId, reason, before, { [field]: status })
    return { targetId, status }
  }
  if (action === 'manageHotArea') {
    const areaId = stringField(payload, 'areaId'); const status = stringField(payload, 'status')
    if (!['CANDIDATE', 'ENABLED', 'HOT', 'DISABLED'].includes(status)) throw new AppError(ErrorCode.VALIDATION_ERROR, '地区状态不正确')
    await db.collection('hotAreas').doc(areaId).update({ data: { status, updatedAt: new Date().toISOString() } })
    await audit(admin.id, 'MANAGE_HOT_AREA', 'hotArea', areaId, stringField(payload, 'reason'), undefined, { status })
    return { areaId, status }
  }
  if (action === 'listAuditLogs') return list('auditLogs', {}, 50)
  throw new Error(`Unknown admin action: ${action}`)
})


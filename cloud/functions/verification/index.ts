import { UserRole, VerificationStatus, type VerificationApplication } from '@aphro/contracts'
import { add, findOne, getById } from '../../repositories/collections'
import { audit, createMain, currentUser, db, objectPayload, requireRole, stringField } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  if (action === 'submitVerification') {
    const user = await currentUser()
    const existing = await findOne<VerificationApplication>('verificationApplications', { userId: user.id, status: VerificationStatus.PENDING })
    if (existing) return existing
    const skills = Array.isArray(payload.skills) ? payload.skills.filter((value): value is string => typeof value === 'string').slice(0, 12) : []
    const representativePostIds = Array.isArray(payload.representativePostIds) ? payload.representativePostIds.filter((value): value is string => typeof value === 'string').slice(0, 12) : []
    if (skills.length === 0 || representativePostIds.length < 3 || payload.rightsConfirmed !== true) throw new Error('认证资料、作品或授权确认不完整')
    const timestamp = new Date().toISOString()
    const id = await add('verificationApplications', {
      userId: user.id, encryptedIdentityRef: stringField(payload, 'encryptedIdentityRef'), materials: [], representativePostIds,
      serviceArea: stringField(payload, 'serviceArea'), bio: stringField(payload, 'bio'), skills,
      rightsConfirmed: true, status: VerificationStatus.PENDING, createdAt: timestamp, updatedAt: timestamp,
    })
    await audit(user.id, 'SUBMIT_VERIFICATION', 'verificationApplication', id, '用户提交认证申请')
    return { id, status: VerificationStatus.PENDING }
  }
  if (action === 'reviewVerification') {
    const admin = await requireRole(UserRole.ADMIN)
    const applicationId = stringField(payload, 'applicationId')
    const application = await getById<VerificationApplication>('verificationApplications', applicationId)
    const approve = payload.approve === true
    const status = approve ? VerificationStatus.APPROVED : VerificationStatus.NEED_MORE_INFO
    const reason = stringField(payload, 'reason')
    await db.collection('verificationApplications').doc(applicationId).update({ data: { status, reviewReason: reason, reviewer: { userId: admin.id, reviewedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() } })
    if (approve) {
      const targetUser = await findOne<{ _id: string; roles: UserRole[] }>('users', { id: application.userId })
      if (targetUser && !targetUser.roles.includes(UserRole.ARTIST)) await db.collection('users').doc(targetUser._id).update({ data: { roles: [...targetUser.roles, UserRole.ARTIST] } })
    }
    await audit(admin.id, 'REVIEW_VERIFICATION', 'verificationApplication', applicationId, reason, { status: application.status }, { status })
    return { applicationId, status }
  }
  throw new Error(`Unknown verification action: ${action}`)
})


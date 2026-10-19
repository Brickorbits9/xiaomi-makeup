import { Router } from 'express'
import { z } from 'zod'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { objectId } from '../lib/portal.js'
import { parse } from '../lib/validation.js'
import { requireAdminUser, requireVerifiedWrite } from '../middleware/auth.js'
import { ArtistProfileModel, ModerationActionModel, UserModel, WorkModel } from '../models/index.js'
import { accountView } from './auth.js'
import { portalTransaction } from '../services/schedule.js'
import type { IUser } from '../models/User.js'
import { accountRole } from '../lib/accountRole.js'

function managedAccountView(user: IUser & { _id: unknown }, profile: { _id: unknown; displayName: string } | null | undefined, workCount: number) {
  const riskLabels: string[] = []
  if (!user.phoneVerifiedAt) riskLabels.push('手机号未绑定')
  if (['PUBLISHER', 'ARTIST'].includes(user.role) && (!profile || !workCount)) riskLabels.push('主页或作品待完善')
  if (user.lastLoginAt && user.lastLoginAt.getTime() < Date.now() - 60 * 86400000) riskLabels.push('60 天未登录，待核查')
  return { ...accountView(user), ...(profile ? { profileId: String(profile._id), displayName: profile.displayName } : {}), workCount, riskLabels, ...(user.disabledReason ? { disabledReason: user.disabledReason } : {}) }
}

const router = Router(); router.use(requireAdminUser, requireVerifiedWrite)
router.get('/accounts', asyncHandler(async (_req, res) => {
  const users = await UserModel.find({}).sort({ createdAt: -1 }).limit(500).lean()
  const profiles = await ArtistProfileModel.find({ userId: { $in: users.map((user) => user._id) } }).lean()
  const counts = await WorkModel.aggregate<{ _id: unknown; count: number }>([{ $match: { artistId: { $in: profiles.map((profile) => profile._id) }, status: { $ne: 'DISABLED' } } }, { $group: { _id: '$artistId', count: { $sum: 1 } } }])
  sendData(res, users.map((user) => {
    const profile = profiles.find((item) => String(item.userId) === String(user._id))
    const workCount = counts.find((item) => String(item._id) === String(profile?._id))?.count || 0
    return managedAccountView(user, profile, workCount)
  }))
}))
router.patch('/accounts/:id', asyncHandler(async (req, res) => {
  const id = objectId(routeParam(req, 'id'))
  const body = parse(z.object({ status: z.enum(['ACTIVE', 'DISABLED']), reason: z.string().trim().min(2).max(300) }), req.body)
  if (id === req.auth!.subject) throw new AppError(422, 'VALIDATION_ERROR', '不能停用当前管理账号')
  const result = await portalTransaction(async (session) => {
    const user = await UserModel.findById(id).session(session)
    if (!user) throw new AppError(404, 'NOT_FOUND', '账号不存在')
    if (accountRole(user) === 'ADMIN') throw new AppError(403, 'PERMISSION_DENIED', '管理账号需由运营负责人核查')
    user.status = body.status; user.disabledReason = body.status === 'DISABLED' ? body.reason : undefined
    await user.save({ session })
    const profile = await ArtistProfileModel.findOneAndUpdate({ userId: id }, { $set: body.status === 'DISABLED' ? { disabled: true, status: 'DISABLED', rejectReason: body.reason } : { disabled: false, status: 'DRAFT', rejectReason: '账号已恢复，请重新提交资料审核' } }, { session, new: true }).lean()
    if (body.status === 'DISABLED') {
      if (profile) await WorkModel.updateMany({ artistId: profile._id, status: { $ne: 'DISABLED' } }, { $set: { status: 'HIDDEN', rejectReason: '发布账号已停用' } }, { session })
    }
    await ModerationActionModel.create([{ adminUserId: req.auth!.subject, action: body.status === 'DISABLED' ? 'DISABLE_ACCOUNT' : 'RESTORE_ACCOUNT', targetType: 'USER', targetId: id, reason: body.reason }], { session })
    const workCount = profile ? await WorkModel.countDocuments({ artistId: profile._id, status: { $ne: 'DISABLED' } }).session(session) : 0
    return managedAccountView(user.toObject(), profile, workCount)
  })
  sendData(res, result)
}))
export default router

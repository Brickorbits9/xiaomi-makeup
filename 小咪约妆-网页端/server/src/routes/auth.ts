import { Router } from 'express'
import { z } from 'zod'
import { AccountStatus, UserRole, type SessionUser } from '@makeup-tool/contracts'
import { normalizePersonalProfileInput } from '@makeup-tool/validation'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { parse } from '../lib/validation.js'
import { UserModel } from '../models/User.js'
import { exchangeWechatCode, exchangeWechatPhoneCode } from '../services/wechat.js'
import { env } from '../config/env.js'
import { requireUser, requireBoundPhone } from '../middleware/auth.js'
import type { IUser } from '../models/User.js'
import { accountRole, hasVerifiedPhone } from '../lib/accountRole.js'
export function accountView(user: IUser & { _id: unknown }, includePersonalProfile = false): SessionUser {
  const role = accountRole(user)
  return { id: String(user._id), role, status: ['ACTIVE', 'NORMAL'].includes(user.status) ? AccountStatus.ACTIVE : AccountStatus.DISABLED, wechatBound: Boolean(user.openid && !/^(mock_|demo_)/.test(user.openid)), phoneBound: hasVerifiedPhone(user), ...(user.phone ? { phoneMasked: user.phone.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2') } : {}), createdAt: user.createdAt.toISOString(), ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt.toISOString() } : {}), ...(includePersonalProfile && user.personalProfile ? { personalProfile: { ...(user.personalProfile.gender === 'male' || user.personalProfile.gender === 'female' ? { gender: user.personalProfile.gender } : {}), nickname: user.personalProfile.nickname, avatar: user.personalProfile.avatar, bio: user.personalProfile.bio, updatedAt: user.personalProfile.updatedAt.toISOString() } } : {}) }
}
const router = Router()
router.post('/wechat', asyncHandler(async (req, res) => {
  const { code, role: requestedRole } = parse(z.object({ code: z.string().min(1).max(200), role: z.enum(['CONSUMER', 'PUBLISHER']).optional() }), req.body)
  const openid = await exchangeWechatCode(code)
  const existing = await UserModel.findOne({ openid }).lean()
  if (existing && ['DISABLED', 'FROZEN', 'DEACTIVATED'].includes(existing.status)) throw new AppError(403, 'ACCOUNT_DISABLED', '账号不可用')
  const role = accountRole({ ...existing, openid }, requestedRole)
  const user = existing
    ? await UserModel.findOneAndUpdate({ openid }, { $set: { role, lastLoginAt: new Date(), ...(existing.status === 'NORMAL' ? { status: 'ACTIVE' } : {}) } }, { new: true }).lean()
    : await UserModel.create({ openid, role, status: 'ACTIVE', lastLoginAt: new Date() }).then((item) => item.toObject())
  if (!user) throw new AppError(500, 'AUTH_ERROR', '登录状态创建失败')
  sendData(res, { token: issueToken({ sub: String(user._id), kind: 'user', role }), user: accountView(user, true) })
}))
router.get('/me', requireUser, asyncHandler(async (req, res) => {
  const user = await UserModel.findById(req.auth!.subject).lean()
  if (!user) throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效')
  if (!['ACTIVE', 'NORMAL'].includes(user.status)) throw new AppError(403, 'ACCOUNT_DISABLED', '账号不可用')
  sendData(res, accountView(user, true))
}))
router.patch('/profile', requireUser, requireBoundPhone, asyncHandler(async (req, res) => {
  let input
  try { input = normalizePersonalProfileInput(req.body, { trustedUploadBaseUrl: env.PUBLIC_BASE_URL }) }
  catch (error) { throw new AppError(422, 'VALIDATION_ERROR', error instanceof Error ? error.message : '个人资料格式不正确') }
  const personalProfile = { ...input, updatedAt: new Date() }
  const user = await UserModel.findOneAndUpdate({ _id: req.auth!.subject, status: { $in: ['ACTIVE', 'NORMAL'] }, phone: { $type: 'string', $ne: '' }, phoneVerifiedAt: { $type: 'date' } }, { $set: { personalProfile } }, { new: true, runValidators: true }).lean()
  if (!user) throw new AppError(403, 'PERMISSION_DENIED', '账号或手机号绑定状态已变化，请重新登录')
  sendData(res, accountView(user, true))
}))
router.post('/phone', requireUser, asyncHandler(async (req, res) => {
  const { code, expectedPhone } = parse(z.object({ code: z.string().trim().min(1).max(300), expectedPhone: z.string().trim().regex(/^1[3-9]\d{9}$/, '请输入正确的手机号码').optional() }), req.body)
  const phone = await exchangeWechatPhoneCode(code)
  if (expectedPhone && expectedPhone !== phone) throw new AppError(422, 'PHONE_MISMATCH', '授权手机号与填写的号码不一致，请重新选择')
  const current = await UserModel.findById(req.auth!.subject).lean()
  if (!current || !['ACTIVE', 'NORMAL'].includes(current.status)) throw new AppError(403, 'ACCOUNT_DISABLED', '账号状态已变化，请重新登录')
  const phoneVerifiedAt = new Date()
  const role = accountRole({ ...current, phone, phoneVerifiedAt })
  try {
    const user = await UserModel.findOneAndUpdate({ _id: req.auth!.subject, status: { $in: ['ACTIVE', 'NORMAL'] } }, { $set: { phone, phoneVerifiedAt, role } }, { new: true, runValidators: true }).lean()
    if (!user) throw new AppError(403, 'ACCOUNT_DISABLED', '账号状态已变化，请重新登录')
    sendData(res, accountView(user, true))
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 11000) throw new AppError(409, 'PHONE_ALREADY_BOUND', '该手机号已绑定其他微信账号，请联系管理团队')
    throw error
  }
}))
router.post('/role', requireUser, requireBoundPhone, asyncHandler(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(['CONSUMER', 'PUBLISHER']) }), req.body)
  if (req.auth!.role === 'ADMIN') {
    const admin = await UserModel.findById(req.auth!.subject).lean()
    if (!admin || !['ACTIVE', 'NORMAL'].includes(admin.status)) throw new AppError(403, 'ACCOUNT_DISABLED', '账号状态已变化，请重新登录')
    sendData(res, accountView(admin, true)); return
  }
  const user = await UserModel.findByIdAndUpdate(req.auth!.subject, { $set: { role } }, { new: true }).lean()
  if (!user) throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效')
  sendData(res, accountView(user, true))
}))
export default router

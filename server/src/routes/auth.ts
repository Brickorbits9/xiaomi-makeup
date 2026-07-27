import { Router } from 'express'
import { z } from 'zod'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { parse } from '../lib/validation.js'
import { UserModel } from '../models/User.js'
import { exchangeWechatCode } from '../services/wechat.js'
import { serialize } from '../lib/serialize.js'

const router = Router()
const loginSchema = z.object({
  code: z.string().min(1).max(200),
  nickname: z.string().trim().min(1).max(50).default('Aphro 用户'),
  avatar: z.string().url().or(z.literal('')).default(''),
})

router.post('/wechat', asyncHandler(async (req, res) => {
  const body = parse(loginSchema, req.body)
  const openid = await exchangeWechatCode(body.code)
  const user = await UserModel.findOneAndUpdate(
    { openid },
    { $setOnInsert: { openid, role: 'CONSUMER', status: 'NORMAL' }, $set: { nickname: body.nickname, avatar: body.avatar } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean()
  if (!user || user.status === 'DEACTIVATED') throw new AppError(403, 'ACCOUNT_DEACTIVATED', '账号已注销')
  if (user.status === 'FROZEN') throw new AppError(403, 'ACCOUNT_FROZEN', '账号已被冻结')
  sendData(res, { token: issueToken({ sub: String(user._id), kind: 'user', role: user.role }), user: serialize(user) })
}))

export default router

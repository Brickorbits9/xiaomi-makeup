import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { z } from 'zod'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { issueToken } from '../lib/tokens.js'
import { parse } from '../lib/validation.js'
import { AdminModel } from '../models/Admin.js'

const router = Router()

router.post('/login', asyncHandler(async (req, res) => {
  const body = parse(z.object({ username: z.string().trim().min(1).max(50), password: z.string().min(8).max(100) }), req.body)
  const admin = await AdminModel.findOne({ username: body.username.toLowerCase() }).select('+passwordHash')
  if (!admin || admin.status !== 'ACTIVE' || !(await bcrypt.compare(body.password, admin.passwordHash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码错误')
  }
  admin.lastLoginAt = new Date()
  await admin.save()
  sendData(res, {
    token: issueToken({ sub: String(admin._id), kind: 'admin', role: 'ADMIN' }),
    admin: { id: String(admin._id), username: admin.username, lastLoginAt: admin.lastLoginAt.toISOString() },
  })
}))

export default router

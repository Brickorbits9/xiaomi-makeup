import { Router } from 'express'
import { z } from 'zod'
import { asyncHandler, sendData } from '../lib/http.js'
import { serialize } from '../lib/serialize.js'
import { parse } from '../lib/validation.js'
import { requireUser } from '../middleware/auth.js'
import { UserModel } from '../models/User.js'

const router = Router()
router.use(requireUser)

router.get('/', asyncHandler(async (req, res) => {
  const user = await UserModel.findById(req.auth!.subject).lean()
  if (!user) throw new Error('Current user disappeared')
  sendData(res, serialize(user))
}))

router.patch('/', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    nickname: z.string().trim().min(1).max(50).optional(),
    avatar: z.string().url().or(z.literal('')).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
  }).refine((value) => Object.keys(value).length > 0), req.body)
  const user = await UserModel.findByIdAndUpdate(req.auth!.subject, { $set: body }, { new: true, runValidators: true }).lean()
  if (!user) throw new Error('Current user disappeared')
  sendData(res, serialize(user))
}))

export default router

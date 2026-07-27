import { Router } from 'express'
import { z } from 'zod'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { serializeCertification } from '../lib/serialize.js'
import { parse } from '../lib/validation.js'
import { requireUser } from '../middleware/auth.js'
import { ArtistCertificationModel } from '../models/ArtistCertification.js'

const router = Router()
router.use(requireUser)

const schema = z.object({
  realName: z.string().trim().min(2).max(50),
  avatar: z.string().url(),
  bio: z.string().trim().min(20).max(500),
  idCardImages: z.array(z.string().url()).min(2).max(2),
  certificateImages: z.array(z.string().url()).min(1).max(5),
  portfolio: z.array(z.string().url()).min(1).max(9),
})

router.get('/me', asyncHandler(async (req, res) => {
  const application = await ArtistCertificationModel.findOne({ userId: req.auth!.subject }).lean()
  sendData(res, application ? serializeCertification(application) : null)
}))

router.post('/', asyncHandler(async (req, res) => {
  const body = parse(schema, req.body)
  const current = await ArtistCertificationModel.findOne({ userId: req.auth!.subject }).lean()
  if (current?.status === 'PENDING') throw new AppError(409, 'CERTIFICATION_PENDING', '认证正在审核中，请勿重复提交')
  if (current?.status === 'APPROVED') throw new AppError(409, 'CERTIFICATION_APPROVED', '认证已经通过')
  const application = await ArtistCertificationModel.findOneAndUpdate(
    { userId: req.auth!.subject },
    { $set: { ...body, bioDeleted: false, status: 'PENDING' }, $unset: { rejectReason: 1, reviewerId: 1, reviewedAt: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
  ).lean()
  if (!application) throw new Error('Certification upsert failed')
  sendData(res, serializeCertification(application), current ? 200 : 201)
}))

export default router

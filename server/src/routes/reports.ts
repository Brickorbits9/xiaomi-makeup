import { Router } from 'express'
import { isValidObjectId } from 'mongoose'
import { z } from 'zod'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { serializeReport } from '../lib/serialize.js'
import { parse } from '../lib/validation.js'
import { requireUser } from '../middleware/auth.js'
import { ArtistCertificationModel, ArtworkModel, CommentModel, ReportModel, UserModel } from '../models/index.js'

const router = Router()
router.use(requireUser)

const schema = z.object({
  targetType: z.enum(['ARTWORK', 'PROFILE', 'COMMENT']),
  targetId: z.string().min(1).max(100),
  reason: z.enum(['SEXUAL_CONTENT', 'FALSE_INFORMATION', 'STOLEN_WORK', 'FRAUD', 'OTHER']),
  description: z.string().trim().max(500).optional(),
})

router.post('/', asyncHandler(async (req, res) => {
  const body = parse(schema, req.body)
  if (!isValidObjectId(body.targetId)) throw new AppError(404, 'TARGET_NOT_FOUND', '被举报内容不存在')
  const exists = body.targetType === 'ARTWORK'
    ? await ArtworkModel.exists({ _id: body.targetId })
    : body.targetType === 'COMMENT'
      ? await CommentModel.exists({ _id: body.targetId })
      : await UserModel.exists({ _id: body.targetId })
  if (!exists) throw new AppError(404, 'TARGET_NOT_FOUND', '被举报内容不存在')

  try {
    const report = await ReportModel.create({
      reportUser: req.auth!.subject,
      targetType: body.targetType,
      targetId: body.targetId,
      reason: body.reason,
      status: 'PENDING',
      ...(body.description ? { description: body.description } : {}),
    })
    if (body.targetType === 'ARTWORK') await ArtworkModel.updateOne({ _id: body.targetId }, { $inc: { reportCount: 1 } })
    if (body.targetType === 'COMMENT') await CommentModel.updateOne({ _id: body.targetId }, { $inc: { reportCount: 1 } })
    if (body.targetType === 'PROFILE') await ArtistCertificationModel.updateOne({ userId: body.targetId }, { $set: { updatedTime: new Date() } })
    sendData(res, serializeReport(report.toObject()), 201)
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new AppError(409, 'ALREADY_REPORTED', '你已经举报过该内容')
    throw error
  }
}))

export default router

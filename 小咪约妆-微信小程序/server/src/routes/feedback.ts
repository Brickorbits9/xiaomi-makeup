import { Router } from 'express'
import { z } from 'zod'
import { FeedbackReason } from '@makeup-tool/contracts'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { parse } from '../lib/validation.js'
import { serializeMvp } from '../lib/serialize.js'
import { FeedbackReportModel } from '../models/index.js'
const router = Router()
router.post('/', asyncHandler(async (req, res) => { const body = parse(z.object({ targetType: z.enum(['WORK', 'ARTIST', 'APP']), targetId: z.string().trim().max(100).optional(), reason: z.nativeEnum(FeedbackReason), description: z.string().trim().min(4).max(500) }), req.body); if (body.targetType !== 'APP' && !body.targetId) throw new AppError(422, 'VALIDATION_ERROR', '请选择要反馈的作品或发布者'); const report = await FeedbackReportModel.create({ ...body, status: 'PENDING' }); sendData(res, serializeMvp(report.toObject()), 201) }))
export default router

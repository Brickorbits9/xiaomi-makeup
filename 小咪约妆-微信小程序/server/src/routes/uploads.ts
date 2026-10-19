import { Router } from 'express'
import { env } from '../config/env.js'
import { AppError, sendData } from '../lib/http.js'
import { requireUser, requireBoundPhone } from '../middleware/auth.js'
import { imageUpload } from '../middleware/upload.js'

const router = Router()

router.post('/', requireUser, requireBoundPhone, imageUpload.array('files', 9), (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined
    if (!files?.length) throw new AppError(422, 'FILE_REQUIRED', '请选择要上传的图片')
    sendData(res, { urls: files.map((file) => `${env.PUBLIC_BASE_URL}/uploads/${file.filename}`) }, 201)
  } catch (error) { next(error) }
})

export default router

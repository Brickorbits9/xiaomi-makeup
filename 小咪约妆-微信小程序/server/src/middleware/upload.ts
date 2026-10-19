import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import multer from 'multer'
import { AppError } from '../lib/http.js'
import { uploadRoot } from '../config/paths.js'

export { uploadRoot }
mkdirSync(uploadRoot, { recursive: true })
const allowed = new Set(['image/jpeg', 'image/png', 'image/webp'])

const storage = multer.diskStorage({
  destination: uploadRoot,
  filename: (_req, file, callback) => {
    const suffix = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' } as Record<string, string>)[file.mimetype] || '.jpg'
    callback(null, `${Date.now()}-${randomUUID()}${suffix}`)
  },
})

export const imageUpload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 9 },
  fileFilter: (_req, file, callback) => {
    if (!allowed.has(file.mimetype)) return callback(new AppError(415, 'UNSUPPORTED_FILE', '仅支持 JPG、PNG 或 WebP 图片'))
    callback(null, true)
  },
})

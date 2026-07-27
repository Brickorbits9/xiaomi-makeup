import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { AppError, errorHandler, notFound, requestContext, sendData } from './lib/http.js'
import { uploadRoot } from './middleware/upload.js'
import adminAuthRoutes from './routes/admin-auth.js'
import adminRoutes from './routes/admin.js'
import artworkRoutes from './routes/artworks.js'
import authRoutes from './routes/auth.js'
import certificationRoutes from './routes/certifications.js'
import profileRoutes from './routes/profile.js'
import reportRoutes from './routes/reports.js'
import uploadRoutes from './routes/uploads.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(requestContext)
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use('/api', cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin)) return callback(null, true)
      callback(new AppError(403, 'CORS_DENIED', '请求来源未被允许'))
    },
    credentials: false,
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/uploads', express.static(uploadRoot, { immutable: true, maxAge: '7d' }))

  app.get('/api/health', (_req, res) => sendData(res, { status: 'ok', service: 'aphro-api', time: new Date().toISOString() }))
  app.use('/api/auth', rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false }), authRoutes)
  app.use('/api/me', profileRoutes)
  app.use('/api/uploads', uploadRoutes)
  app.use('/api/certifications', certificationRoutes)
  app.use('/api/artworks', artworkRoutes)
  app.use('/api/reports', reportRoutes)
  app.use('/api/admin/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }), adminAuthRoutes)
  app.use('/api/admin', adminRoutes)

  const adminRoot = resolve(process.cwd(), 'apps/admin/dist')
  if (existsSync(adminRoot)) {
    app.use('/admin', express.static(adminRoot))
    app.get(/^\/admin(?:\/.*)?$/, (_req, res) => res.sendFile(resolve(adminRoot, 'index.html')))
  }

  app.use(notFound)
  app.use(errorHandler)
  return app
}

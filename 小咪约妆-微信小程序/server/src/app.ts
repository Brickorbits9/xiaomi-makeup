import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { projectRoot } from './config/paths.js'
import { AppError, errorHandler, notFound, requestContext, sendData } from './lib/http.js'
import { uploadRoot } from './middleware/upload.js'
import authRoutes from './routes/auth.js'
import legalRoutes from './routes/legal.js'
import feedbackRoutes from './routes/feedback.js'
import moderationRoutes from './routes/moderation.js'
import publicRoutes from './routes/public.js'
import publisherRoutes from './routes/publisher.js'
import uploadRoutes from './routes/uploads.js'
import assistantRoutes from './routes/assistant.js'
import reservationRoutes from './routes/reservations.js'
import calendarRoutes from './routes/calendar.js'
import customerRoutes from './routes/customers.js'
import notificationRoutes from './routes/notifications.js'
import accountRoutes from './routes/accounts.js'
import campaignRoutes, { publicCampaignRoutes } from './routes/campaigns.js'

export function createApp() {
  const app = express(); app.disable('x-powered-by'); app.use(requestContext); app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use('/api', cors({ origin(origin, callback) { if (!origin || env.corsOrigins.includes(origin)) return callback(null, true); callback(new AppError(403, 'CORS_DENIED', '请求来源未被允许')) }, credentials: false }))
  app.use(express.json({ limit: '1mb' })); app.use('/uploads', express.static(uploadRoot, { immutable: true, maxAge: '7d' }))
  const demoAssetRoot = resolve(projectRoot, 'apps/miniapp/src/static/demo'); if (existsSync(demoAssetRoot)) app.use('/demo-assets', express.static(demoAssetRoot, { immutable: true, maxAge: '7d' }))
  app.get('/api/health', (_req, res) => sendData(res, { status: 'ok', service: 'makeup-tool-api', time: new Date().toISOString() }))
  app.use('/api/legal', legalRoutes)
  app.use('/api/auth', rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }), authRoutes)
  app.use('/api/public', publicRoutes)
  app.use('/api/public', publicCampaignRoutes)
  app.use('/api/assistant', rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }), assistantRoutes)
  app.use('/api/feedback-reports', rateLimit({ windowMs: 10 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), feedbackRoutes)
  app.use('/api/publisher', publisherRoutes)
  app.use('/api/uploads', uploadRoutes)
  app.use('/api/admin', moderationRoutes)
  app.use('/api/admin', accountRoutes)
  app.use('/api/admin', campaignRoutes)
  app.use('/api/reservations', reservationRoutes)
  app.use('/api/calendar', calendarRoutes)
  app.use('/api/customers', customerRoutes)
  app.use('/api/notifications', notificationRoutes)
  app.use(notFound); app.use(errorHandler); return app
}

import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { AppError, errorHandler, notFound, requestContext } from './lib/http.js'
import { createAssistantRoutes } from './routes/assistant.js'

export function createAssistantGateway() {
  const app = express()
  app.disable('x-powered-by')
  app.use(requestContext)
  app.use(helmet())
  app.use(cors({ origin(origin, callback) {
    const localOrigins = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
    if (!origin || env.corsOrigins.includes(origin) || (env.NODE_ENV !== 'production' && localOrigins.test(origin))) return callback(null, true)
    callback(new AppError(403, 'CORS_DENIED', '请求来源未被允许'))
  } }))
  app.use(express.json({ limit: '32kb' }))
  app.use('/api/assistant', rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }), createAssistantRoutes({ gateway: true }))
  app.use(notFound)
  app.use(errorHandler)
  return app
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.ASSISTANT_PORT || 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ASSISTANT_PORT 格式不正确')
  createAssistantGateway().listen(port, '127.0.0.1', () => console.log(`需求助手已启动：http://localhost:${port}/api/assistant/status`))
}

import { fileURLToPath } from 'node:url'
import { config as loadEnv } from 'dotenv'
import { z } from 'zod'

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true })

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/aphro'),
  JWT_SECRET: z.string().min(32).default('development-only-secret-change-me-now'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_JWT_EXPIRES_IN: z.string().default('8h'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  WECHAT_APP_ID: z.string().default(''),
  WECHAT_APP_SECRET: z.string().default(''),
  ALLOW_MOCK_WECHAT_LOGIN: z.enum(['true', 'false']).default('true'),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  throw new Error(`环境变量配置错误：${parsed.error.issues.map((issue) => issue.message).join('；')}`)
}
if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET.startsWith('development-')) {
  throw new Error('生产环境必须配置独立 JWT_SECRET')
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean),
  allowMockWechatLogin: parsed.data.ALLOW_MOCK_WECHAT_LOGIN === 'true',
}

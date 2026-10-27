import { resolve } from 'node:path'
import { config as loadEnv } from 'dotenv'
import { z } from 'zod'
import { projectRoot } from './paths.js'
loadEnv({ path: resolve(projectRoot, '.env'), quiet: true })
const schema = z.object({
  LEGAL_OPERATOR_NAME: z.string().default(''), LEGAL_CONTACT: z.string().default(''),
  LEGAL_AI_PROVIDER_NAME: z.string().default(''), LEGAL_AI_PROVIDER_CONTACT: z.string().default(''), LEGAL_AI_DATA_REGION: z.string().default(''),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'), PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/makeup_tool'), JWT_SECRET: z.string().min(32).default('development-only-secret-change-me-now'), JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'), PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'), WECHAT_APP_ID: z.string().default(''), WECHAT_APP_SECRET: z.string().default(''),
  ALLOW_MOCK_WECHAT_LOGIN: z.enum(['true', 'false']).default('true'), ADMIN_OPENIDS: z.string().default(''), ADMIN_PHONES: z.string().default('').refine((value) => value.split(',').every((phone) => !phone.trim() || /^1[3-9]\d{9}$/.test(phone.trim())), '管理员手机号配置不正确'),
  WECHAT_SUBSCRIBE_TEMPLATE_ID: z.string().default(''), WECHAT_SUBSCRIBE_TEMPLATE_FIELDS: z.string().default(''),
  WECHAT_MINIPROGRAM_STATE: z.enum(['developer', 'trial', 'formal']).default('formal'), REMINDER_LEAD_HOURS: z.coerce.number().int().min(1).max(72).default(24),
  DEEPSEEK_API_KEY: z.string().default(''), AI_API_BASE_URL: z.string().url().default('https://api.deepseek.com'), AI_MODEL: z.string().min(1).default('deepseek-flash'), AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(12000),
})
const parsed = schema.safeParse(process.env)
if (!parsed.success) throw new Error(`环境变量配置错误：${parsed.error.issues.map((issue) => issue.message).join('；')}`)
if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET.startsWith('development-')) throw new Error('生产环境必须配置独立 JWT_SECRET')
export const env = { ...parsed.data, corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean), allowMockWechatLogin: parsed.data.ALLOW_MOCK_WECHAT_LOGIN === 'true', adminOpenids: new Set(parsed.data.ADMIN_OPENIDS.split(',').map((value) => value.trim()).filter(Boolean)), adminPhones: new Set(parsed.data.ADMIN_PHONES.split(',').map((value) => value.trim()).filter(Boolean)) }

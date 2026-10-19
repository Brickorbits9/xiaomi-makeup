import { createHash } from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from '../lib/http.js'

interface WechatSessionResponse {
  openid?: string
  session_key?: string
  unionid?: string
  errcode?: number
  errmsg?: string
}

export async function exchangeWechatCode(code: string): Promise<string> {
  if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET) {
    if (!env.allowMockWechatLogin || env.NODE_ENV === 'production') {
      throw new AppError(503, 'WECHAT_NOT_CONFIGURED', '微信登录尚未配置')
    }
    return `mock_${createHash('sha256').update(code).digest('hex').slice(0, 28)}`
  }

  const params = new URLSearchParams({
    appid: env.WECHAT_APP_ID,
    secret: env.WECHAT_APP_SECRET,
    js_code: code,
    grant_type: 'authorization_code',
  })
  const response = await fetch(`https://api.weixin.qq.com/sns/jscode2session?${params.toString()}`, { signal: AbortSignal.timeout(8000) })
  const data = await response.json() as WechatSessionResponse
  if (!response.ok || !data.openid || data.errcode) {
    throw new AppError(401, 'WECHAT_LOGIN_FAILED', '微信登录失败，请稍后重试', { errcode: data.errcode })
  }
  return data.openid
}

let cachedToken: { token: string; expiresAt: number } | undefined
let tokenRequest: Promise<string> | undefined
export async function wechatAccessToken(): Promise<string> {
  if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET) throw new AppError(503, 'WECHAT_NOT_CONFIGURED', '微信服务尚未配置')
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token
  if (tokenRequest) return tokenRequest
  tokenRequest = (async () => {
    try {
      const response = await fetch('https://api.weixin.qq.com/cgi-bin/stable_token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant_type: 'client_credential', appid: env.WECHAT_APP_ID, secret: env.WECHAT_APP_SECRET, force_refresh: false }), signal: AbortSignal.timeout(8000) })
      const data = await response.json() as { access_token?: string; expires_in?: number; errcode?: number }
      if (!response.ok || !data.access_token || data.errcode) throw new AppError(503, 'WECHAT_SERVICE_UNAVAILABLE', '微信服务暂时不可用')
      cachedToken = { token: data.access_token, expiresAt: Date.now() + Math.max(60, (data.expires_in || 7200) - 120) * 1000 }
      return data.access_token
    } catch { throw new AppError(503, 'WECHAT_SERVICE_UNAVAILABLE', '微信服务暂时不可用') }
  })()
  try { return await tokenRequest } finally { tokenRequest = undefined }
}

/** Only the short-lived getPhoneNumber code is accepted; client-supplied phone numbers are never trusted. */
export async function exchangeWechatPhoneCode(code: string): Promise<string> {
  const token = await wechatAccessToken()
  try {
    const response = await fetch(`https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(8000) })
    const data = await response.json() as { errcode?: number; phone_info?: { purePhoneNumber?: string; countryCode?: string; watermark?: { appid?: string } } }
    const phone = data.phone_info?.purePhoneNumber
    if (!response.ok || data.errcode !== 0 || !phone || !/^1[3-9]\d{9}$/.test(phone) || (data.phone_info?.countryCode && data.phone_info.countryCode !== '86') || data.phone_info?.watermark?.appid !== env.WECHAT_APP_ID) throw new AppError(422, 'PHONE_BINDING_FAILED', '微信手机号授权已失效，请重新授权')
    return phone
  } catch (error) { if (error instanceof AppError) throw error; throw new AppError(503, 'WECHAT_SERVICE_UNAVAILABLE', '微信手机号服务暂时不可用') }
}

type TemplateValue = 'title' | 'time' | 'location' | 'remark'
export function reminderTemplateFields(): Record<string, TemplateValue> | null {
  if (!env.WECHAT_SUBSCRIBE_TEMPLATE_ID || !env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS) return null
  try {
    const value: unknown = JSON.parse(env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const entries = Object.entries(value)
    if (!entries.length || entries.some(([key, field]) => !/^(thing|time)\d{1,3}$/.test(key) || !['title', 'time', 'location', 'remark'].includes(String(field)))) return null
    if (entries.some(([key, field]) => key.startsWith('time') ? field !== 'time' : field === 'time')) return null
    return value as Record<string, TemplateValue>
  } catch { return null }
}

export function reminderSettings() { return { enabled: Boolean(env.WECHAT_APP_ID && env.WECHAT_APP_SECRET && reminderTemplateFields()), templateId: env.WECHAT_SUBSCRIBE_TEMPLATE_ID || '' } }

export async function sendWechatReminder(openid: string, values: Record<TemplateValue, string>, page = 'pages/booking/index'): Promise<boolean> {
  const mapping = reminderTemplateFields()
  if (!reminderSettings().enabled || !mapping || openid.startsWith('mock_')) return false
  const token = await wechatAccessToken()
  const data = Object.fromEntries(Object.entries(mapping).map(([key, field]) => [key, { value: key.startsWith('thing') ? [...values[field]].slice(0, 20).join('') : values[field] }]))
  try {
    const response = await fetch(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ touser: openid, template_id: env.WECHAT_SUBSCRIBE_TEMPLATE_ID, page, miniprogram_state: env.WECHAT_MINIPROGRAM_STATE, lang: 'zh_CN', data }), signal: AbortSignal.timeout(8000) })
    const result = await response.json() as { errcode?: number }
    return response.ok && result.errcode === 0
  } catch { return false }
}

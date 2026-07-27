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

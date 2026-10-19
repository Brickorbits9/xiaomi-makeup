import tcb from '@cloudbase/node-sdk'
import { ErrorCode } from '@makeup-tool/contracts'
import { AppError } from './runtime'

// The SDK reads SCF-injected context. Never initialize it with event fields or
// expose a raw HTTP function whose caller can supply platform context headers.
export const cloudbaseServer = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV })
export interface WebCaller { uid: string; anonymous: boolean }
export function trustedWebCaller(): WebCaller | undefined {
  const info = cloudbaseServer.auth().getUserInfo()
  if (!info.uid || typeof info.uid !== 'string') return undefined
  return { uid: info.uid, anonymous: info.isAnonymous === true }
}

export function normalizePhone(value: unknown): string {
  if (typeof value !== 'string') throw new AppError(ErrorCode.VALIDATION_ERROR, '请输入正确的手机号码')
  const phone = value.trim().replace(/^\+86/, '')
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请输入正确的手机号码')
  return phone
}
export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw new AppError(ErrorCode.VALIDATION_ERROR, '请输入正确的邮箱地址')
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请输入正确的邮箱地址')
  return email
}
export async function verifyWebEmail(uid: string, value: unknown): Promise<string> {
  const email = normalizeEmail(value)
  let response: { userInfo?: { uid?: unknown; email?: unknown; email_verified?: unknown; emailVerified?: unknown; email_confirmed_at?: unknown }; code?: unknown }
  try { response = await cloudbaseServer.auth().queryUserInfo({ platform: 'EMAIL', platformId: email }) as typeof response }
  catch { throw new AppError(ErrorCode.NETWORK_ERROR, '身份验证服务暂不可用，请稍后重试') }
  const user = response.userInfo
  // EMAIL is a privileged platform identity lookup, not a profile/email field
  // supplied by the browser. Do not pass uid into queryUserInfo: it would take
  // precedence over the EMAIL lookup and defeat ownership verification.
  const confirmedAt = typeof user?.email_confirmed_at === 'string' ? Date.parse(user.email_confirmed_at) : NaN
  const positiveConfirmation = user?.email_verified === true || user?.emailVerified === true || (Number.isFinite(confirmedAt) && confirmedAt > 0 && confirmedAt <= Date.now())
  const explicitUnconfirmed = (user?.email_verified !== undefined && user.email_verified !== true) || (user?.emailVerified !== undefined && user.emailVerified !== true) || (user?.email_confirmed_at !== undefined && (!Number.isFinite(confirmedAt) || confirmedAt <= 0 || confirmedAt > Date.now()))
  // Legacy Node directory responses may omit confirmation metadata. Fail closed
  // by default. This private switch is a deployment attestation: the operator
  // must verify OTP-only enrollment and disable password/no-verification/custom
  // registration paths in that exact environment before enabling it.
  const attestedOtpOnly = process.env.WEB_EMAIL_OTP_ONLY_CONFIRMED === 'true'
  if (!response.code && user?.uid === uid && !explicitUnconfirmed && (positiveConfirmation || attestedOtpOnly) && (!user.email || normalizeEmail(user.email) === email)) return email
  if (user?.uid === uid && !explicitUnconfirmed && !positiveConfirmation) throw new AppError(ErrorCode.PERMISSION_DENIED, '邮箱身份确认策略尚未核验，请联系维护者配置邮箱验证服务')
  throw new AppError(ErrorCode.PERMISSION_DENIED, '邮箱尚未通过验证，请重新获取验证码登录')
}

/** The submitted phone is only a lookup hint. Ownership comes from the
 * privileged authentication directory and must match the runtime caller UID. */
export async function verifyWebPhone(uid: string, value: unknown): Promise<string> {
  const phone = normalizePhone(value)
  for (const platformId of [`+86${phone}`, phone]) {
    let response: { userInfo?: { uid?: unknown }; code?: unknown }
    try { response = await cloudbaseServer.auth().queryUserInfo({ platform: 'PHONE', platformId }) as typeof response }
    catch { throw new AppError(ErrorCode.NETWORK_ERROR, '身份验证服务暂不可用，请稍后重试') }
    if (!response.code && response.userInfo?.uid === uid) return phone
  }
  throw new AppError(ErrorCode.PERMISSION_DENIED, '手机号尚未通过验证，请重新获取验证码登录')
}

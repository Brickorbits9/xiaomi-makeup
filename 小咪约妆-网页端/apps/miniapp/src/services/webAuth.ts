import type { ApiResult, AuthSession, SessionUser, UserRole } from '@makeup-tool/contracts'
import type cloudbase from '@cloudbase/js-sdk'

type CloudApp = ReturnType<typeof cloudbase.init>
type VerifyOtp = (input: { token: string }) => Promise<{ error?: { message?: string } | null; data?: unknown }>
type VerifyPhoneChange = (input: { phone: string; token: string }) => Promise<{ error?: { message?: string } | null; data?: unknown }>
const APP_SESSION_KEY = 'makeup-tool-cloud-session-v1'
const PHONE_CHANGE_KEY = 'makeup-tool-web-phone-change-v1'
let appPromise: Promise<CloudApp> | undefined
type LoginMethod = 'phone' | 'email'
let challenge: { method: LoginMethod; identifier: string; expiresAt: number; verify: VerifyOtp; verifiedCode?: string } | undefined
interface PhoneChange { phone: string; challenge: string; expiresAt: string; verified?: boolean; verify?: VerifyPhoneChange }
let phoneChange: PhoneChange | undefined
let nextSendAt = 0
let authGeneration = 0
let authTail: Promise<unknown> = Promise.resolve()
export const isWebBrowser = () => typeof window !== 'undefined' && typeof document !== 'undefined'

function serialAuth<T>(start: () => Promise<T>): Promise<T> {
  const result = authTail.then(start, start)
  authTail = result.catch(() => {})
  return result
}
function phoneNumber(value: string): string {
  const phone = value.trim()
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请输入正确的手机号码')
  return phone
}
export const isWebPhoneLoginEnabled = () => import.meta.env.VITE_WEB_PHONE_LOGIN_ENABLED === 'true'
function requirePhoneService() { if (!isWebPhoneLoginEnabled()) throw new Error('手机号验证暂未开通，请使用邮箱验证码登录；已有账户仍可继续使用') }
function emailAddress(value: string): string {
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) throw new Error('请输入有效的邮箱地址')
  return email
}
export async function getWebCloudApp(): Promise<CloudApp> {
  if (!isWebBrowser()) throw new Error('请在浏览器中使用网页登录')
  const env = import.meta.env.VITE_CLOUDBASE_ENV_ID?.trim()
  if (!env) throw new Error('网页登录服务尚未配置，请联系维护者填写云环境 ID')
  const region = import.meta.env.VITE_CLOUDBASE_REGION || 'ap-shanghai'
  if (!appPromise) appPromise = import('@cloudbase/js-sdk').then(({ default: cloudbase }) => cloudbase.init({ env, region, ...(import.meta.env.VITE_CLOUDBASE_PUBLISHABLE_KEY ? { accessKey: import.meta.env.VITE_CLOUDBASE_PUBLISHABLE_KEY } : {}) }))
  return appPromise
}
async function ensurePlatformSession(): Promise<CloudApp> {
  return serialAuth(async () => {
    const app = await getWebCloudApp()
    const { data, error } = await app.auth.getSession()
    if (error) throw new Error(error.message || '登录状态检查失败，请重新登录')
    if (!data.session) {
      const anonymous = await app.auth.signInAnonymously({})
      if (anonymous.error) throw new Error('公开浏览服务尚未启用，请维护者检查云环境匿名登录和安全域名配置')
    }
    return app
  })
}
export async function callWebCloud<T>(name: string, action: string, payload: unknown): Promise<{ result?: ApiResult<T> }> {
  const app = await ensurePlatformSession()
  return invokeWebCloud<T>(app, name, action, payload)
}
async function invokeWebCloud<T>(app: CloudApp, name: string, action: string, payload: unknown): Promise<{ result?: ApiResult<T> }> {
  const response = await app.callFunction({ name, data: { action, payload }, parse: true })
  const result = typeof response.result === 'string' ? JSON.parse(response.result) as ApiResult<T> : response.result as ApiResult<T> | undefined
  return { result }
}
function persistPhoneChange(value: PhoneChange): void {
  const { verify, ...serializable } = value
  uni.setStorageSync(PHONE_CHANGE_KEY, serializable)
}
export async function sendWebPhoneChangeCode(value: string): Promise<{ cooldownSeconds: number }> {
  requirePhoneService()
  const phone = phoneNumber(value)
  return serialAuth(async () => {
    if (Date.now() < nextSendAt) throw new Error(`请 ${Math.ceil((nextSendAt - Date.now()) / 1000)} 秒后再获取验证码`)
    const generation = ++authGeneration
    const app = await getWebCloudApp()
    if ((import.meta.env.VITE_CLOUDBASE_REGION || 'ap-shanghai') !== 'ap-shanghai') throw new Error('短信验证需要上海地域云环境，请联系维护者配置')
    // Preflight captures the original verified UID/account and rejects conflicts
    // before the platform updates its phone directory. Do not sign out here.
    const { result } = await invokeWebCloud<{ challenge: string; expiresAt: string }>(app, 'auth', 'prepareWebPhoneChange', { phone })
    if (!result?.ok) throw new Error(result && !result.ok ? result.error.message : '换绑检查失败，请重试')
    if (generation !== authGeneration) throw new Error('换绑流程已取消，请重试')
    phoneChange = { phone, ...result.data }
    persistPhoneChange(phoneChange)
    const { data, error } = await app.auth.updateUser({ phone: `+86${phone}` })
    const verify = data && 'verifyOtp' in data ? data.verifyOtp : undefined
    if (error || typeof verify !== 'function') throw new Error(error?.message || '当前短信服务暂不支持换绑，请联系维护者检查配置')
    if (generation !== authGeneration) throw new Error('换绑流程已取消，请重试')
    phoneChange.verify = verify as VerifyPhoneChange
    nextSendAt = Date.now() + 60_000
    return { cooldownSeconds: 60 }
  })
}
export async function confirmWebPhoneChange(value: string, code: string): Promise<SessionUser> {
  const phone = phoneNumber(value)
  if (!/^\d{6}$/.test(code.trim())) throw new Error('请输入 6 位短信验证码')
  const generation = authGeneration
  const pending = phoneChange || uni.getStorageSync(PHONE_CHANGE_KEY) as PhoneChange | undefined
  if (!pending || pending.phone !== phone || !/^[a-f0-9]{64}$/.test(pending.challenge) || Date.parse(pending.expiresAt) <= Date.now()) throw new Error('换绑已过期，请重新登录后重试；若短信已验证，请使用新号码登录以恢复保存')
  await serialAuth(async () => {
    if (!pending.verified && pending.verify) {
      const result = await pending.verify({ phone: `+86${phone}`, token: code.trim() })
      if (result.error) throw new Error(result.error.message || '验证码不正确或已过期')
      if (generation !== authGeneration) throw new Error('换绑流程已取消，请使用新号码重新登录')
      pending.verified = true
      persistPhoneChange(pending)
    }
    // After a refresh the callback no longer exists. The server still requires
    // the new PHONE directory entry to match the same authenticated UID.
  })
  const { result } = await callWebCloud<SessionUser>('auth', 'rebindWebPhone', { phone, challenge: pending.challenge })
  if (!result?.ok) throw new Error(result && !result.ok ? result.error.message : '新号码验证后保存失败，请重试确认')
  if (generation !== authGeneration) throw new Error('换绑流程已取消，请重新登录')
  phoneChange = undefined
  uni.removeStorageSync(PHONE_CHANGE_KEY)
  return result.data
}
async function sendLoginCode(method: LoginMethod, identifier: string): Promise<{ cooldownSeconds: number }> {
  if (Date.now() < nextSendAt) throw new Error(`请 ${Math.ceil((nextSendAt - Date.now()) / 1000)} 秒后再获取验证码`)
  const generation = ++authGeneration
  return serialAuth(async () => {
    if (generation !== authGeneration) throw new Error('验证流程已取消，请重新获取验证码')
    if (Date.now() < nextSendAt) throw new Error(`请 ${Math.ceil((nextSendAt - Date.now()) / 1000)} 秒后再获取验证码`)
    const app = await getWebCloudApp()
    if (method === 'phone' && (import.meta.env.VITE_CLOUDBASE_REGION || 'ap-shanghai') !== 'ap-shanghai') throw new Error('短信登录需要上海地域云环境，请联系维护者配置')
    const signedOut = await app.auth.signOut()
    if (signedOut && 'error' in signedOut && signedOut.error) throw new Error('旧登录状态未退出，请刷新页面后重试')
    if (generation !== authGeneration) throw new Error('验证流程已取消，请重新获取验证码')
    uni.removeStorageSync(APP_SESSION_KEY)
    challenge = undefined
    const input = method === 'email' ? { email: identifier, options: { shouldCreateUser: true } } : { phone: `+86${identifier}`, options: { shouldCreateUser: true } }
    const { data, error } = await app.auth.signInWithOtp(input)
    if (error || !data?.verifyOtp) throw new Error(error?.message || (method === 'email' ? '邮件验证码未发送，请检查邮箱登录服务配置' : '短信验证码未发送，请检查短信服务配置'))
    if (generation !== authGeneration) throw new Error('验证流程已取消，请重新获取验证码')
    challenge = { method, identifier, expiresAt: Date.now() + 5 * 60_000, verify: data.verifyOtp as VerifyOtp }
    nextSendAt = Date.now() + 60_000
    return { cooldownSeconds: 60 }
  })
}
async function loginWithCode(method: LoginMethod, identifier: string, code: string, role: UserRole): Promise<AuthSession> {
  const generation = authGeneration
  const token = code.trim()
  if (!/^\d{6}$/.test(token)) throw new Error(method === 'email' ? '请输入 6 位邮箱验证码' : '请输入 6 位短信验证码')
  await serialAuth(async () => {
    if (!challenge || challenge.method !== method || challenge.identifier !== identifier || challenge.expiresAt < Date.now()) throw new Error(method === 'email' ? '请先为当前邮箱获取验证码' : '请先为当前手机号获取验证码')
    if (generation !== authGeneration) throw new Error('登录流程已取消，请重新登录')
    if (challenge.verifiedCode && challenge.verifiedCode !== token) throw new Error('请使用本次已验证的验证码重试')
    if (!challenge.verifiedCode) {
      const result = await challenge.verify({ token })
      if (result.error) throw new Error(result.error.message || '验证码不正确或已过期，请重试')
      if (generation !== authGeneration) throw new Error('登录流程已取消，请重新登录')
      challenge.verifiedCode = token
    }
  })
  const payload = method === 'email' ? { method: 'email', email: identifier, role } : { phone: identifier, role }
  const { result } = await callWebCloud<AuthSession>('auth', 'webLogin', payload)
  if (!result?.ok) throw new Error(result && !result.ok ? result.error.message : '账号注册未完成，请重试验证')
  if (generation !== authGeneration) throw new Error('登录流程已取消，请重新登录')
  challenge = undefined
  establishWebSession()
  return result.data
}
export async function sendWebLoginCode(value: string): Promise<{ cooldownSeconds: number }> { requirePhoneService(); return sendLoginCode('phone', phoneNumber(value)) }
export async function loginWebPhone(value: string, code: string, role: UserRole): Promise<AuthSession> { requirePhoneService(); return loginWithCode('phone', phoneNumber(value), code, role) }
export async function sendWebEmailLoginCode(value: string): Promise<{ cooldownSeconds: number }> { return sendLoginCode('email', emailAddress(value)) }
export async function loginWebEmail(value: string, code: string, role: UserRole): Promise<AuthSession> { return loginWithCode('email', emailAddress(value), code, role) }
export function establishWebSession(): void { uni.setStorageSync(APP_SESSION_KEY, 'signed-in') }
export function cancelWebLoginAttempt(): void { authGeneration++; phoneChange = undefined; uni.removeStorageSync(PHONE_CHANGE_KEY) }
export function hasWebSession(): boolean { return uni.getStorageSync(APP_SESSION_KEY) === 'signed-in' }
export async function logoutWeb(): Promise<void> {
  cancelWebLoginAttempt()
  challenge = undefined
  uni.removeStorageSync(APP_SESSION_KEY)
  if (!isWebBrowser() || !import.meta.env.VITE_CLOUDBASE_ENV_ID?.trim()) return
  await serialAuth(async () => {
    const app = await getWebCloudApp()
    const result = await app.auth.signOut()
    if (result && 'error' in result && result.error) throw new Error('云会话退出未完成，请刷新页面')
  })
}
export async function resolveWebImageUrls(fileIDs: string[]): Promise<Record<string, string>> {
  if (!fileIDs.length) return {}
  const { result } = await callWebCloud<Record<string, string>>('auth', 'resolveImages', { fileIDs: [...new Set(fileIDs)].slice(0, 30) })
  if (!result?.ok) throw new Error(result && !result.ok ? result.error.message : '图片读取失败')
  return result.data
}
export async function uploadWebImage(filePath: string): Promise<string> {
  const response = await fetch(filePath)
  if (!response.ok) throw new Error('无法读取所选图片，请重新选择')
  const blob = await response.blob()
  if (blob.size > 2 * 1024 * 1024) throw new Error('请选择不超过 2MB 的图片')
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '')
    reader.readAsDataURL(blob)
  })
  const { result } = await callWebCloud<{ fileID: string }>('auth', 'uploadImage', { base64 })
  if (!result?.ok) throw new Error(result && !result.ok ? result.error.message : '图片上传失败')
  return result.data.fileID
}

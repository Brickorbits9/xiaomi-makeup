import type {
  PublicAvailabilitySnapshot,
  ApiEnvelope,
  ApiFailure,
  ApiResult,
  AppConfig,
  AssistantStatus,
  StyleAgentRequest,
  StylePlanResult,
  DemandParseResult,
  ArtistProfile,
  ArtistProfileInput,
  AuthSession,
  ErrorCode,
  FeedbackReason,
  FeedbackReport,
  FeedbackStatus,
  FeedbackTargetType,
  PublicCatalog,
  ReviewStatus,
  Work,
  WorkInput,
  UserRole, SessionUser, Booking, BookingInput, BookingStatus, AvailabilityBlock, AvailabilityInput,
  ClientRecord, ClientRecordInput, PlatformNotification, Campaign, CampaignInput, ManagedAccount,
  AccountStatus, ReminderSettings, PersonalProfileInput,
  LegalConsentInput, LegalConsentReceipt, LegalScene, LegalServiceStatus,
} from '@makeup-tool/contracts'
import { DEMO_LEGAL_SERVICE_STATUS, buildStylePlanLocally, normalizeStyleAgentRequest, normalizeStylePlanResult, parseDemandLocally } from '@makeup-tool/validation'
import { callWebCloud, cancelWebLoginAttempt, isWebBrowser, uploadWebImage } from './webAuth'
import { assertActiveLegalConsent as readActiveLegalConsent, assertLegalConsentInput, createDemoLegalConsent, rememberLegalConsent, withdrawLocalLegalConsent } from './legalConsent'
export { bindDemoLegalConsentBooking, configureLegalAccount, listLocalLegalConsents } from './legalConsent'
export { establishWebSession } from './webAuth'

const dataMode = import.meta.env.VITE_DATA_MODE ?? 'demo'
const cloudEnvId = import.meta.env.VITE_CLOUDBASE_ENV_ID ?? ''
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api').replace(/\/$/, '')
const assistantBaseUrl = (import.meta.env.VITE_ASSISTANT_API_BASE_URL ?? '').replace(/\/$/, '')
const TOKEN_KEY = 'makeup-tool-api-token'
const CLOUD_SESSION_KEY = 'makeup-tool-cloud-session-v1'
const PHONE_VERIFICATION_KEY = 'makeup-tool-pending-phone-verification-v1'
const LEGACY_TOKEN_KEYS = ['yizhimi-makeup-api-token', 'aphro-api-token']
let sessionInvalidated: (() => void) | undefined
export function setSessionInvalidationHandler(handler: () => void) { sessionInvalidated = handler }
function invalidateSession() { clearSession(); sessionInvalidated?.() }

export const runtimeConfig = {
  dataMode,
  cloudEnvId,
  apiBaseUrl,
  isDemo: dataMode === 'demo',
  isCloud: dataMode === 'cloud',
  isApi: dataMode === 'api',
  isBrowser: isWebBrowser(),
  allowAdminDemo: dataMode === 'demo' && import.meta.env.VITE_ENABLE_ADMIN_DEMO === 'true',
} as const

// Only in-flight reads are shared. Successful results are never cached here;
// every write/session change gives subsequent reads a fresh request boundary.
const pendingReads = new Map<string, Promise<unknown>>()
let readRevision = 0
function shareRead<T>(key: string, start: () => Promise<T>): Promise<T> {
  const pending = pendingReads.get(key)
  if (pending) return pending as Promise<T>
  const request = start().finally(() => { if (pendingReads.get(key) === request) pendingReads.delete(key) })
  pendingReads.set(key, request)
  return request
}
function withDeadline<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), milliseconds)
    work.then((value) => { clearTimeout(timer); resolve(value) }, (error) => { clearTimeout(timer); reject(error) })
  })
}
const cloudReadActions = new Set(['auth:me', 'public:getCatalog', 'public:getCampaigns', 'publisher:getProfile', 'publisher:listWorks', 'booking:list', 'calendar:list', 'calendar:publicList', 'customer:list', 'notification:list', 'notification:settings', 'operations:accounts', 'operations:campaigns', 'admin:list', 'assistant:status', 'auth:resolveImages', 'favorites:list', 'analytics:summary'])
export async function callCloud<T>(name: string, action: string, payload: unknown, options: { fresh?: boolean } = {}): Promise<T> {
  if (!runtimeConfig.isCloud) throw new Error('当前未启用 CloudBase 数据模式')
  if (!cloudEnvId) throw new Error('请先配置 CloudBase 环境 ID')
  if (!isWebBrowser() && (typeof wx === 'undefined' || !wx.cloud)) throw new Error('云环境不可用，请检查运行平台')
  const requestAuthGeneration = authGeneration
  const readOnly = cloudReadActions.has(`${name}:${action}`)
  if (readOnly && options.fresh) readRevision++
  const execute = async (): Promise<T> => {
    // Some CloudBase failures never settle the bridge promise. Bound the wait
    // without allowing a late reply to change auth or reuse a timed-out flight.
    const response = await withDeadline(isWebBrowser() ? callWebCloud<T>(name, action, payload) : wx.cloud.callFunction({ name, data: { action, payload } }), name === 'assistant' ? 35_000 : 15_000, readOnly ? '加载超时，请稍后重试' : '请求超时，请先查看最新记录再重试')
    const result = response.result as ApiResult<T> | undefined
    if (!result) throw new Error('云函数未返回结果')
    if (!result.ok) {
      if (result.error.code === 'AUTH_REQUIRED' && requestAuthGeneration === authGeneration) invalidateSession()
      const error = new Error(result.error.message) as Error & { code?: ErrorCode }
      error.code = result.error.code
      throw error
    }
    if (!readOnly) readRevision++
    return result.data
  }
  return readOnly ? shareRead(`cloud:${requestAuthGeneration}:${readRevision}:${name}:${action}:${JSON.stringify(payload)}`, execute) : execute()
}

function token(): string {
  const current = String(uni.getStorageSync(TOKEN_KEY) || '')
  if (current) return current
  for (const key of LEGACY_TOKEN_KEYS) {
    const legacy = String(uni.getStorageSync(key) || '')
    if (legacy) {
      uni.setStorageSync(TOKEN_KEY, legacy)
      return legacy
    }
  }
  return ''
}

export function hasSession(): boolean { return runtimeConfig.isCloud ? uni.getStorageSync(CLOUD_SESSION_KEY) === 'signed-in' : Boolean(token()) }
export function hasPendingPhoneVerification(): boolean { return uni.getStorageSync(PHONE_VERIFICATION_KEY) === true }
export function setPendingPhoneVerification(pending: boolean): void {
  if (pending) uni.setStorageSync(PHONE_VERIFICATION_KEY, true)
  else uni.removeStorageSync(PHONE_VERIFICATION_KEY)
}
let authGeneration = 0
export function clearSession(): void {
  cancelWebLoginAttempt()
  authGeneration++
  pendingReads.clear()
  const keys = [TOKEN_KEY, ...LEGACY_TOKEN_KEYS, CLOUD_SESSION_KEY, PHONE_VERIFICATION_KEY]
  keys.forEach((key) => uni.removeStorageSync(key))
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export async function requestApi<T>(path: string, options: { method?: Method; data?: unknown; authenticated?: boolean; fresh?: boolean } = {}): Promise<T> {
  if (!runtimeConfig.isApi) throw new Error('当前未启用统一 API 数据模式')
  const requestToken = options.authenticated === false ? '' : token()
  const requestAuthGeneration = authGeneration
  const method = options.method ?? 'GET'
  if (method === 'GET' && options.fresh) readRevision++
  const execute = async (): Promise<T> => {
    const response = await withDeadline(uni.request({
      url: `${apiBaseUrl}${path}`,
      method: method as UniApp.RequestOptions['method'],
      data: options.data as UniApp.RequestOptions['data'],
      header: requestToken ? { Authorization: `Bearer ${requestToken}` } : {},
      timeout: 15_000,
    }), 15_000, method === 'GET' ? '加载超时，请稍后重试' : '请求超时，请先查看最新记录再重试')
    const body = response.data as ApiEnvelope<T> | ApiFailure
    if (!body || typeof body !== 'object' || !('success' in body)) throw new Error('服务响应格式不正确')
    if (response.statusCode < 200 || response.statusCode >= 300 || !body.success) {
      if (response.statusCode === 401 && requestToken && requestToken === token() && requestAuthGeneration === authGeneration) invalidateSession()
      throw new Error(!body.success && body.error?.message ? body.error.message : '网络请求失败')
    }
    if (method !== 'GET') readRevision++
    return body.data
  }
  return method === 'GET' ? shareRead(`api:${requestAuthGeneration}:${readRevision}:${requestToken}:${path}:${JSON.stringify(options.data)}`, execute) : execute()
}

async function requestAssistant<T>(path: string, data?: unknown): Promise<T> {
  const baseUrl = runtimeConfig.isApi ? apiBaseUrl : assistantBaseUrl
  if (!baseUrl) throw new Error('尚未配置需求助手服务')
  const response = await withDeadline(uni.request({ url: `${baseUrl}/assistant${path}`, method: data === undefined ? 'GET' : 'POST', data: data as UniApp.RequestOptions['data'], header: { 'Content-Type': 'application/json' }, timeout: 35000 }), 35_000, '需求助手响应超时，请稍后重试')
  const body = response.data as ApiEnvelope<T> | ApiFailure
  if (!body || typeof body !== 'object' || !('success' in body)) throw new Error('需求助手响应格式不正确')
  if (response.statusCode < 200 || response.statusCode >= 300 || !body.success) throw new Error(!body.success && body.error?.message ? body.error.message : '需求助手暂不可用')
  return body.data
}

export async function getAssistantStatus(): Promise<AssistantStatus> {
  return runtimeConfig.isCloud ? await callCloud('assistant', 'status', {}) : await requestAssistant('/status')
}

export async function getLegalServiceStatus(): Promise<LegalServiceStatus>
{
  if (runtimeConfig.isDemo) return { ...DEMO_LEGAL_SERVICE_STATUS }
  const status = runtimeConfig.isCloud ? await callCloud<LegalServiceStatus>('legal', 'status', {}) : await requestApi<LegalServiceStatus>('/legal/status', { authenticated: false, fresh: true })
  const ready = status?.ready === true && status.recordMode === 'server' && /^[a-f0-9]{64}$/.test(status.serviceContextHash || '') && typeof status.operatorName === 'string' && Boolean(status.operatorName.trim()) && typeof status.contact === 'string' && Boolean(status.contact.trim())
  const aiReady = ready && status.aiReady === true && status.aiProviderName === 'DeepSeek' && typeof status.aiProviderContact === 'string' && Boolean(status.aiProviderContact.trim()) && status.aiDataRegion === 'CN'
  return { ...status, ready, aiReady }
}

export function assertActiveLegalConsent(id: string | undefined, scene: LegalScene)
{
  const receipt = readActiveLegalConsent(id, scene)
  const expectedMode = runtimeConfig.isDemo ? 'device-demo' : 'server'
  const expectedSubject = runtimeConfig.isDemo ? 'demo-device' : 'account'
  if (receipt.recordMode !== expectedMode || receipt.subjectType !== expectedSubject) throw new Error('本次授权记录不属于当前服务模式，请重新确认。')
  return receipt
}

export async function createLegalConsent(input: LegalConsentInput): Promise<LegalConsentReceipt>
{
  assertLegalConsentInput(input)
  const status = await getLegalServiceStatus()
  if (input.serviceContextHash !== status.serviceContextHash) throw new Error('服务主体或数据接收方信息已变化，请重新检查并确认。')
  if (!status.ready || input.scene === 'STYLE_AI_SUMMARY' && !status.aiReady) throw new Error('运营主体、联系渠道或AI处理信息尚未完成公示，暂不能继续此操作。你仍可浏览或使用本地规则。')
  if (runtimeConfig.isDemo) return createDemoLegalConsent(input)
  const receipt = runtimeConfig.isCloud ? await callCloud<LegalConsentReceipt>('legal', 'create', input) : await requestApi<LegalConsentReceipt>('/legal/consents', { method: 'POST', data: input })
  if (receipt.scene !== input.scene || receipt.documentId !== input.documentId || receipt.version !== input.version || receipt.contentHash !== input.contentHash || receipt.serviceContextHash !== input.serviceContextHash || receipt.recordMode !== 'server' || receipt.subjectType !== 'account' || receipt.withdrawnAt) throw new Error('授权记录未通过核对，请重新确认。')
  rememberLegalConsent(receipt)
  return assertActiveLegalConsent(receipt.id, input.scene)
}

export async function withdrawLegalConsent(id: string): Promise<LegalConsentReceipt>
{
  if (runtimeConfig.isDemo) return withdrawLocalLegalConsent(id)
  if (runtimeConfig.isCloud) await callCloud('legal', 'withdraw', { id })
  else await requestApi(`/legal/consents/${encodeURIComponent(id)}/withdraw`, { method: 'POST', data: {} })
  return withdrawLocalLegalConsent(id)
}

/** Face photos and landmarks never enter this request. The shared validator rejects extra fields. */
export async function generateStylePlan(input: StyleAgentRequest): Promise<StylePlanResult> {
  const payload = normalizeStyleAgentRequest(input)
  if (!payload.useAi) return buildStylePlanLocally(payload)
  if (runtimeConfig.isDemo) throw new Error('本机演示不发送远程AI请求，可使用本地规则。')
  assertActiveLegalConsent(payload.consentReceiptId, 'STYLE_AI_SUMMARY')
  try {
    const response = runtimeConfig.isCloud
      ? await callCloud<StylePlanResult>('assistant', 'style', payload)
      : await requestApi<StylePlanResult>('/assistant/style', { method: 'POST', data: payload })
    return normalizeStylePlanResult(response, payload)
  } catch {
    return { ...buildStylePlanLocally({ ...payload, useAi: false }), notice: 'AI 暂未完成，已生成本地建议。你可以返回偏好页重试。' }
  }
}

export async function parseAssistantDemand(text: string, config: AppConfig, useAi: boolean, consentReceiptId?: string): Promise<DemandParseResult> {
  if (!useAi) return parseDemandLocally(text, config)
  if (runtimeConfig.isDemo) throw new Error('本机演示不发送远程AI请求，可使用本地规则。')
  assertActiveLegalConsent(consentReceiptId, 'STYLE_AI_SUMMARY')
  const options = { areas: config.areas, styleTags: config.styleTags, sceneTags: config.sceneTags }
  try {
    const payload = { text, config: options, useAi: true, consentReceiptId }
    return runtimeConfig.isCloud ? await callCloud('assistant', 'parse', payload) : await requestApi('/assistant/parse', { method: 'POST', data: payload })
  } catch { return { ...parseDemandLocally(text, config), notice: '需求助手暂不可用，已切换为本地整理。请核对需求卡。' } }
}

export async function loginWechat(role: UserRole): Promise<AuthSession> {
  if (isWebBrowser()) throw new Error('网页版请使用手机验证码登录；微信授权请进入小程序')
  const generation = ++authGeneration
  const login = await withDeadline(uni.login({ provider: 'weixin' }), 15_000, '微信登录超时，请重新尝试')
  if (generation !== authGeneration) throw new Error('登录流程已取消，请重新选择入口')
  if (!login.code) throw new Error('未获取到微信登录凭证')
  const session = runtimeConfig.isCloud
    ? await callCloud<AuthSession>('auth', 'login', { code: login.code, role })
    : await requestApi<AuthSession>('/auth/wechat', { method: 'POST', authenticated: false, data: { code: login.code, role } })
  if (generation !== authGeneration) throw new Error('登录流程已取消，请重新选择入口')
  if (runtimeConfig.isApi) uni.setStorageSync(TOKEN_KEY, session.token)
  if (runtimeConfig.isCloud) uni.setStorageSync(CLOUD_SESSION_KEY, 'signed-in')
  return session
}
export const loginPublisher = () => loginWechat('PUBLISHER' as UserRole)
export const loginConsumer = () => loginWechat('CONSUMER' as UserRole)
export async function getAccount(): Promise<SessionUser> { return runtimeConfig.isCloud ? callCloud('auth', 'me', {}) : requestApi('/auth/me') }
export async function saveAccountPersonalProfile(input: PersonalProfileInput): Promise<SessionUser> { return runtimeConfig.isCloud ? callCloud('auth', 'saveProfile', input) : requestApi('/auth/profile', { method: 'PATCH', data: input }) }
export async function bindAccountPhone(code: string, expectedPhone?: string): Promise<SessionUser> {
  if (expectedPhone !== undefined && !/^1[3-9]\d{9}$/.test(expectedPhone.trim())) throw new Error('请填写正确的手机号码')
  const payload = { code, ...(expectedPhone === undefined ? {} : { expectedPhone: expectedPhone.trim() }) }
  return runtimeConfig.isCloud ? callCloud('auth', 'bindPhone', payload) : requestApi('/auth/phone', { method: 'POST', data: payload })
}
export async function switchAccountRole(role: UserRole): Promise<SessionUser> { return runtimeConfig.isCloud ? callCloud('auth', 'switchRole', { role }) : requestApi('/auth/role', { method: 'POST', data: { role } }) }

export async function listBookings(scope: 'consumer' | 'artist'): Promise<Booking[]> { return runtimeConfig.isCloud ? callCloud('booking', 'list', { scope }) : requestApi(`/reservations?scope=${scope}`) }
export async function sendBooking(input: BookingInput): Promise<Booking> { return runtimeConfig.isCloud ? callCloud('booking', 'create', input) : requestApi('/reservations', { method: 'POST', data: input }) }
export async function changeBooking(id: string, status: BookingStatus, reason: string, consentReceiptId?: string): Promise<Booking>
{
  const payload = { status, reason, ...(consentReceiptId ? { consentReceiptId } : {}) }
  return runtimeConfig.isCloud ? callCloud('booking', 'update', { id, ...payload }) : requestApi(`/reservations/${encodeURIComponent(id)}`, { method: 'PATCH', data: payload })
}
export async function listAvailability(artistId?: string): Promise<AvailabilityBlock[]> { return runtimeConfig.isCloud ? callCloud('calendar', 'list', { ...(artistId ? { artistId } : {}) }) : requestApi(`/calendar/availability${artistId ? `?artistId=${encodeURIComponent(artistId)}` : ''}`, { authenticated: !artistId }) }
export async function getPublicAvailability(artistIds: string[], date: string): Promise<PublicAvailabilitySnapshot>
{
  if (runtimeConfig.isCloud) return callCloud('calendar', 'publicList', { artistIds, date })
  return requestApi(`/calendar/public-availability?artistIds=${encodeURIComponent(artistIds.join(','))}&date=${encodeURIComponent(date)}`, { authenticated: false })
}
export async function sendAvailability(input: AvailabilityInput): Promise<AvailabilityBlock> { return runtimeConfig.isCloud ? callCloud('calendar', 'create', input) : requestApi('/calendar/availability', { method: 'POST', data: input }) }
export async function removeAvailability(id: string): Promise<unknown> { return runtimeConfig.isCloud ? callCloud('calendar', 'delete', { id }) : requestApi(`/calendar/availability/${encodeURIComponent(id)}`, { method: 'DELETE' }) }
export async function listClients(): Promise<ClientRecord[]> { return runtimeConfig.isCloud ? callCloud('customer', 'list', {}) : requestApi('/customers') }
export async function sendClient(input: ClientRecordInput): Promise<ClientRecord> { return runtimeConfig.isCloud ? callCloud('customer', 'save', input) : requestApi('/customers', { method: 'PUT', data: input }) }
export async function removeClient(id: string): Promise<unknown> { return runtimeConfig.isCloud ? callCloud('customer', 'delete', { id }) : requestApi(`/customers/${encodeURIComponent(id)}`, { method: 'DELETE' }) }
export async function listNotifications(): Promise<PlatformNotification[]> { return runtimeConfig.isCloud ? callCloud('notification', 'list', {}) : requestApi('/notifications') }
export async function markNotificationRead(id: string): Promise<unknown> { return runtimeConfig.isCloud ? callCloud('notification', 'read', { id }) : requestApi(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }) }
export async function getReminderSettings(): Promise<ReminderSettings> { return runtimeConfig.isCloud ? callCloud('notification', 'settings', {}) : requestApi('/notifications/settings') }
export async function subscribeBookingReminder(bookingId: string, accepted: boolean): Promise<unknown> { return runtimeConfig.isCloud ? callCloud('notification', 'subscribe', { bookingId, accepted }) : requestApi('/notifications/subscribe', { method: 'POST', data: { bookingId, accepted } }) }
export async function listCampaigns(managed = false): Promise<Campaign[]> { return runtimeConfig.isCloud ? callCloud(managed ? 'operations' : 'public', managed ? 'campaigns' : 'getCampaigns', {}) : requestApi(managed ? '/admin/campaigns' : '/public/campaigns', { authenticated: managed }) }
export async function sendCampaign(input: CampaignInput): Promise<Campaign> { return runtimeConfig.isCloud ? callCloud('operations', 'saveCampaign', input) : requestApi('/admin/campaigns', { method: 'PUT', data: input }) }
export async function listManagedAccounts(): Promise<ManagedAccount[]> { return runtimeConfig.isCloud ? callCloud('operations', 'accounts', {}) : requestApi('/admin/accounts') }
export async function changeManagedAccount(id: string, status: AccountStatus, reason: string): Promise<ManagedAccount> { return runtimeConfig.isCloud ? callCloud('operations', 'updateAccount', { id, status, reason }) : requestApi(`/admin/accounts/${encodeURIComponent(id)}`, { method: 'PATCH', data: { status, reason } }) }

export async function getPublicCatalog(force = false): Promise<PublicCatalog> {
  if (runtimeConfig.isCloud) return callCloud('public', 'getCatalog', {}, { fresh: force })
  return requestApi('/public/catalog', { authenticated: false, fresh: force })
}

export async function createFeedback(payload: { targetType: FeedbackTargetType; targetId?: string; reason: FeedbackReason; description?: string }): Promise<FeedbackReport> {
  if (runtimeConfig.isCloud) return callCloud('feedback', 'create', payload)
  return requestApi('/feedback-reports', { method: 'POST', authenticated: false, data: payload })
}

export async function getPublisherProfile(): Promise<ArtistProfile | null> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'getProfile', {})
  return requestApi('/publisher/profile')
}

export async function savePublisherProfile(payload: ArtistProfileInput): Promise<ArtistProfile> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'saveProfile', payload)
  return requestApi('/publisher/profile', { method: 'PUT', data: payload })
}

export async function submitPublisherProfile(): Promise<ArtistProfile> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'submitProfile', {})
  return requestApi('/publisher/profile/submit', { method: 'POST' })
}

export async function savePublisherWork(payload: WorkInput): Promise<Work> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'saveWork', payload)
  return requestApi('/publisher/works', { method: 'POST', data: payload })
}

export async function getPublisherWorks(): Promise<Work[]> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'listWorks', {})
  return requestApi('/publisher/works')
}

export async function submitPublisherWork(id: string): Promise<Work> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'submitWork', { id })
  return requestApi(`/publisher/works/${id}/submit`, { method: 'POST' })
}

export async function deletePublisherWork(id: string): Promise<Work> {
  if (runtimeConfig.isCloud) return callCloud('publisher', 'deleteWork', { id })
  return requestApi(`/publisher/works/${id}`, { method: 'DELETE' })
}

export async function uploadImages(paths: string[]): Promise<string[]> {
  if (runtimeConfig.isCloud) {
    if (isWebBrowser()) return Promise.all(paths.map(uploadWebImage))
    const urls: string[] = []
    for (const filePath of paths) {
      const suffix = filePath.match(/\.[a-zA-Z0-9]+$/)?.[0]?.toLowerCase() || '.jpg'
      const cloudPath = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 9)}${suffix}`
      const uploaded = await withDeadline(wx.cloud.uploadFile({ cloudPath, filePath }), 60_000, '图片上传超时，请重新尝试')
      urls.push(uploaded.fileID)
    }
    return urls
  }
  if (!runtimeConfig.isApi) return paths
  const urls: string[] = []
  for (const filePath of paths) {
    const uploaded = await withDeadline(new Promise<string[]>((resolve, reject) => {
      uni.uploadFile({
        url: `${apiBaseUrl}/uploads`, filePath, name: 'files', header: { Authorization: `Bearer ${token()}` },
        success(result) {
          try {
            const body = JSON.parse(result.data) as ApiEnvelope<{ urls: string[] }> | ApiFailure
            if (result.statusCode >= 200 && result.statusCode < 300 && body.success) resolve(body.data.urls)
            else reject(new Error(!body.success ? body.error.message : '图片上传失败'))
          } catch { reject(new Error('图片上传响应格式错误')) }
        },
        fail: reject,
      })
    }), 60_000, '图片上传超时，请重新尝试')
    urls.push(...uploaded)
  }
  return urls
}

export async function moderate(target: 'profiles' | 'works' | 'reports' | 'publishers', id: string, payload: { status?: ReviewStatus | FeedbackStatus; reason: string }) {
  if (runtimeConfig.isCloud) return callCloud('admin', 'moderate', { target, id, ...payload })
  return requestApi(`/admin/${target}/${id}`, { method: 'PATCH', data: payload })
}

export async function getModerationQueue(target: 'profiles'): Promise<ArtistProfile[]>
export async function getModerationQueue(target: 'works'): Promise<Work[]>
export async function getModerationQueue(target: 'reports'): Promise<FeedbackReport[]>
export async function getModerationQueue(target: 'publishers'): Promise<ArtistProfile[]>
export async function getModerationQueue(target: 'profiles' | 'works' | 'reports' | 'publishers'): Promise<ArtistProfile[] | Work[] | FeedbackReport[]> {
  if (runtimeConfig.isCloud) return callCloud('admin', 'list', { target })
  return requestApi(`/admin/${target}`)
}

import type {
  ApiEnvelope,
  ApiFailure,
  ArtistCertificationRecord,
  ArtworkRecord,
  AuthSession,
  ErrorCode,
  PageResult,
  ReportReason,
  ReportRecord,
  ReportTargetType,
  ServiceType,
  SessionUser,
} from '@aphro/contracts'
import type { ApiResult } from '@aphro/contracts'

const dataMode = import.meta.env.VITE_DATA_MODE ?? 'demo'
const cloudEnvId = import.meta.env.VITE_CLOUDBASE_ENV_ID ?? ''
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api').replace(/\/$/, '')
const TOKEN_KEY = 'aphro-api-token'

export const runtimeConfig = {
  dataMode,
  cloudEnvId,
  apiBaseUrl,
  isDemo: dataMode === 'demo',
  isCloud: dataMode === 'cloud' && Boolean(cloudEnvId),
  isApi: dataMode === 'api',
} as const

export async function callCloud<T>(name: string, action: string, payload: unknown): Promise<T> {
  if (!runtimeConfig.isCloud) throw new Error('当前未启用 CloudBase 数据模式')
  const response = await wx.cloud.callFunction({ name, data: { action, payload } })
  const result = response.result as ApiResult<T> | undefined
  if (!result) throw new Error('云函数未返回结果')
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & { code?: ErrorCode }
    error.code = result.error.code
    throw error
  }
  return result.data
}

function token(): string { return uni.getStorageSync(TOKEN_KEY) || '' }
export function hasApiSession(): boolean { return Boolean(token()) }
export function clearApiSession(): void { uni.removeStorageSync(TOKEN_KEY) }

export async function requestApi<T>(path: string, options: { method?: 'GET' | 'POST' | 'DELETE'; data?: unknown; authenticated?: boolean } = {}): Promise<T> {
  if (!runtimeConfig.isApi) throw new Error('当前未启用统一 API 数据模式')
  const response = await uni.request({
    url: `${apiBaseUrl}${path}`,
    method: options.method ?? 'GET',
    data: options.data as UniApp.RequestOptions['data'],
    header: options.authenticated === false || !token() ? {} : { Authorization: `Bearer ${token()}` },
    timeout: 15_000,
  })
  const body = response.data as ApiEnvelope<T> | ApiFailure
  if (response.statusCode < 200 || response.statusCode >= 300 || !body.success) {
    throw new Error(body && !body.success ? body.error.message : '网络请求失败')
  }
  return body.data
}

export async function wechatLogin(profile?: { nickname?: string; avatar?: string }): Promise<AuthSession> {
  const login = await uni.login({ provider: 'weixin' })
  if (!login.code) throw new Error('未获取到微信登录凭证')
  const session = await requestApi<AuthSession>('/auth/wechat', {
    method: 'POST', authenticated: false,
    data: { code: login.code, nickname: profile?.nickname || 'Aphro 用户', avatar: profile?.avatar || '' },
  })
  uni.setStorageSync(TOKEN_KEY, session.token)
  return session
}

export async function ensureApiSession(profile?: { nickname?: string; avatar?: string }): Promise<void> {
  if (!runtimeConfig.isApi || token()) return
  await wechatLogin(profile)
}

export function getMe() { return requestApi<SessionUser>('/me') }

export async function uploadImages(paths: string[]): Promise<string[]> {
  if (!runtimeConfig.isApi) return paths
  await ensureApiSession()
  const urls: string[] = []
  for (const filePath of paths) {
    const uploaded = await new Promise<string[]>((resolve, reject) => {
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
    })
    urls.push(...uploaded)
  }
  return urls
}

export function submitCertification(payload: Omit<ArtistCertificationRecord, 'id' | 'userId' | 'applicant' | 'status' | 'rejectReason' | 'reviewedAt' | 'createdTime' | 'updatedTime'>) {
  return requestApi<ArtistCertificationRecord>('/certifications', { method: 'POST', data: payload })
}

export function getMyCertification() { return requestApi<ArtistCertificationRecord | null>('/certifications/me') }

export function publishArtwork(payload: { images: string[]; description: string; price: number; serviceType: ServiceType }) {
  return requestApi<ArtworkRecord>('/artworks', { method: 'POST', data: payload })
}

export function getApprovedArtworks(page = 1, serviceType?: ServiceType) {
  const serviceFilter = serviceType ? `&serviceType=${encodeURIComponent(serviceType)}` : ''
  return requestApi<PageResult<ArtworkRecord>>(`/artworks?page=${page}&pageSize=20${serviceFilter}`, { authenticated: false })
}
export function getArtwork(id: string) { return requestApi<ArtworkRecord>(`/artworks/${id}`, { authenticated: false }) }
export interface ArtworkComment { id: string; content: string; author?: { id: string; nickname: string; avatar: string }; createdTime: string }
export function getArtworkComments(id: string) { return requestApi<PageResult<ArtworkComment>>(`/artworks/${id}/comments?page=1&pageSize=50`, { authenticated: false }) }
export function publishArtworkComment(id: string, content: string) { return requestApi<ArtworkComment>(`/artworks/${id}/comments`, { method: 'POST', data: { content } }) }

export function getMyArtworks(page = 1) { return requestApi<PageResult<ArtworkRecord>>(`/artworks/mine?page=${page}&pageSize=50`) }

export function submitReport(payload: { targetType: ReportTargetType; targetId: string; reason: ReportReason; description?: string }) {
  return requestApi<ReportRecord>('/reports', { method: 'POST', data: payload })
}

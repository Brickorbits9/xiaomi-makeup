import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, CampaignStatus, UserRole, type ArtistProfileInput, type SessionUser } from '@makeup-tool/contracts'
import { demoArtists } from '@/data/seed'
import { useMakeupToolStore } from './makeupTool'

const api = vi.hoisted(() => ({
  runtimeConfig: { isDemo: false, isApi: true, isCloud: false },
  clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), setPendingPhoneVerification: vi.fn(), hasSession: vi.fn(), getAccount: vi.fn(), loginPublisher: vi.fn(),
  getPublisherProfile: vi.fn(), getPublisherWorks: vi.fn(), savePublisherProfile: vi.fn(),
  listBookings: vi.fn(), listAvailability: vi.fn(), listClients: vi.fn(), listNotifications: vi.fn(),
  listManagedAccounts: vi.fn(), listCampaigns: vi.fn(), getModerationQueue: vi.fn(),
}))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))

const at = '2026-10-09T00:00:00.000Z'
const user = (id: string, role = UserRole.PUBLISHER): SessionUser => ({ id, role, status: AccountStatus.ACTIVE, phoneBound: true, wechatBound: true, createdAt: at, personalProfile: { gender: 'female', nickname: '测试用户', bio: '', avatar: '', updatedAt: at } })
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((accept) => { resolve = accept }); return { promise, resolve } }

beforeEach(() => {
  vi.resetAllMocks()
  const storage = new Map<string, unknown>()
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, value), removeStorageSync: (key: string) => storage.delete(key) })
  setActivePinia(createPinia())
  api.hasSession.mockReturnValue(true)
  api.loginPublisher.mockResolvedValue({ token: 'test', user: user('user-a') })
  api.getPublisherProfile.mockResolvedValue(null)
  api.getPublisherWorks.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllGlobals() })

describe('签出和切换身份期间的晚响应', () => {
  it('旧预约请求签出后返回，不重新填入私有记录', async () => {
    const response = deferred<unknown[]>()
    api.listBookings.mockReturnValue(response.promise)
    const store = useMakeupToolStore()
    store.establishAccount(user('user-a', UserRole.CONSUMER))
    const pending = store.loadBookings('consumer')
    store.signOut()
    response.resolve([{ id: 'old-booking', startAt: at, consumerName: '旧账号私有姓名' }])
    await pending
    expect(store.signedIn).toBe(false)
    expect(store.bookings).toEqual([])
  })

  it('更换账号后，日程、客户、通知和团队数据的旧响应全部丢弃', async () => {
    const replies = Array.from({ length: 5 }, () => deferred<unknown[]>())
    api.listAvailability.mockReturnValue(replies[0]!.promise)
    api.listClients.mockReturnValue(replies[1]!.promise)
    api.listNotifications.mockReturnValue(replies[2]!.promise)
    api.listManagedAccounts.mockReturnValue(replies[3]!.promise)
    api.listCampaigns.mockReturnValue(replies[4]!.promise)
    const store = useMakeupToolStore()
    store.establishAccount(user('admin-a', UserRole.ADMIN))
    const pending = Promise.all([store.loadAvailability(), store.loadClients(), store.loadNotifications(), store.loadOperations()])
    store.signOut()
    store.establishAccount(user('consumer-b', UserRole.CONSUMER))
    replies.forEach((reply) => reply.resolve([{ id: 'old-private-record' }]))
    await pending
    expect(store.account?.id).toBe('consumer-b')
    for (const records of [store.availability, store.clients, store.notifications, store.managedAccounts, store.campaigns]) expect(records).toEqual([])
  })

  it('同账号切换预约视图时，先发后回的请求不会覆盖最新列表', async () => {
    const old = deferred<unknown[]>(), latest = deferred<unknown[]>()
    api.listBookings.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
    const store = useMakeupToolStore()
    store.establishAccount(user('user-a'))
    const consumerRequest = store.loadBookings('consumer'), artistRequest = store.loadBookings('artist')
    latest.resolve([{ id: 'artist-booking', startAt: at }])
    await artistRequest
    old.resolve([{ id: 'consumer-booking', startAt: at }])
    await consumerRequest
    expect(store.bookings.map((item) => item.id)).toEqual(['artist-booking'])
  })

  it('进入团队端后，较早发出的公开活动请求不能覆盖完整草稿', async () => {
    const publicReply = deferred<unknown[]>()
    api.listCampaigns.mockReturnValueOnce(publicReply.promise).mockResolvedValueOnce([{ id: 'private-draft', status: CampaignStatus.DRAFT }])
    api.listManagedAccounts.mockResolvedValue([])
    const store = useMakeupToolStore()
    const publicRequest = store.loadCampaigns()
    store.establishAccount(user('admin-a', UserRole.ADMIN))
    await store.loadOperations()
    publicReply.resolve([{ id: 'public-campaign', status: CampaignStatus.PUBLISHED }])
    await publicRequest
    expect(store.campaigns.map((item) => item.id)).toEqual(['private-draft'])
  })

  it('旧账号登录后的私有资料晚返回，不恢复签出状态或覆盖新身份', async () => {
    const profileReply = deferred<unknown>()
    const started = deferred<void>()
    api.getPublisherProfile.mockImplementation(() => { started.resolve(); return profileReply.promise })
    const store = useMakeupToolStore()
    const pending = store.signInAsPublisher()
    await started.promise
    expect(api.getPublisherProfile).toHaveBeenCalledOnce()
    store.signOut()
    store.establishAccount(user('user-b'))
    profileReply.resolve({ ...demoArtists[0], userId: 'user-a', contacts: { wechatId: 'old-private-contact' } })
    await pending
    expect(store.account?.id).toBe('user-b')
    expect(store.currentPublisher).toBeUndefined()
    expect(store.publisherWorks).toEqual([])
  })

  it('冷启动恢复的旧身份晚返回，不覆盖用户主动登录的新账号', async () => {
    const response = deferred<SessionUser>()
    api.getAccount.mockReturnValue(response.promise)
    const store = useMakeupToolStore()
    const pending = store.restoreSession()
    store.establishAccount(user('user-b', UserRole.CONSUMER))
    response.resolve(user('user-a'))
    await pending
    expect(store.account?.id).toBe('user-b')
    expect(api.getPublisherProfile).not.toHaveBeenCalled()
  })

  it('保存旧主页的晚响应不合并进新账号私有资料', async () => {
    const response = deferred<unknown>()
    api.savePublisherProfile.mockReturnValue(response.promise)
    const store = useMakeupToolStore()
    store.establishAccount(user('user-a'))
    const input: ArtistProfileInput = { serviceGenderScope: 'same_gender', displayName: '', avatar: '', bio: '', areaIds: [], styles: [], scenes: [], referencePrice: 0, services: [], serviceNotes: '', contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false } }
    const pending = expect(store.saveProfile(input)).rejects.toThrow('账户已切换')
    store.signOut()
    store.establishAccount(user('user-b'))
    response.resolve({ ...demoArtists[0], userId: 'user-a' })
    await pending
    expect(store.currentPublisher).toBeUndefined()
    expect(store.account?.id).toBe('user-b')
  })
})

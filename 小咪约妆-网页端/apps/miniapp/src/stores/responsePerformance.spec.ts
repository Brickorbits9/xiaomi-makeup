import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, ReviewStatus, UserRole } from '@makeup-tool/contracts'
import { demoConfig, demoArtists, demoWorks } from '@/data/seed'
import { useMakeupToolStore } from './makeupTool'

const api = vi.hoisted(() => ({
  runtimeConfig: { isDemo: false, isApi: true, isCloud: false },
  setSessionInvalidationHandler: vi.fn(), clearSession: vi.fn(),
  getPublicCatalog: vi.fn(), getModerationQueue: vi.fn(), moderate: vi.fn(),
  savePublisherWork: vi.fn(), savePublisherProfile: vi.fn(), loginPublisher: vi.fn(),
}))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))
const catalog = () => ({ config: structuredClone(demoConfig), artists: structuredClone(demoArtists), works: structuredClone(demoWorks) })
function deferred<T>() { let resolve!: (value: T) => void, reject!: (reason: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('uni', { getStorageSync: () => '', setStorageSync: vi.fn(), removeStorageSync: vi.fn() })
  setActivePinia(createPinia())
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('公开目录响应与刷新', () => {
  it('启动和页面并发读取目录时只发出一份请求', async () => {
    const reply = deferred<ReturnType<typeof catalog>>()
    api.getPublicCatalog.mockReturnValue(reply.promise)
    const store = useMakeupToolStore()
    const pending = Promise.all([store.loadPublicCatalog(), store.loadPublicCatalog(), store.loadPublicCatalog()])
    reply.resolve(catalog())
    await pending
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(1)
  })

  it('十秒内复用已加载目录，过期刷新不把图片内容切回加载屏', async () => {
    vi.useFakeTimers()
    api.getPublicCatalog.mockResolvedValueOnce(catalog())
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    const original = store.works.map((item) => item.id)
    await store.loadPublicCatalog({ type: 'tap', detail: { force: true } })
    await store.loadPublicCatalog(null)
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10_001)
    const refresh = deferred<ReturnType<typeof catalog>>()
    api.getPublicCatalog.mockReturnValueOnce(refresh.promise)
    const pending = store.loadPublicCatalog()
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(2)
    expect(store.loading).toBe(false)
    expect(store.catalogRefreshing).toBe(true)
    expect(store.works.map((item) => item.id)).toEqual(original)
    refresh.resolve(catalog())
    await pending
    expect(store.catalogRefreshing).toBe(false)
  })

  it('强制刷新绕过短复用，较早目录晚返回不能复活已撤下作品', async () => {
    api.getPublicCatalog.mockResolvedValueOnce(catalog())
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    const old = deferred<ReturnType<typeof catalog>>(), latest = deferred<ReturnType<typeof catalog>>()
    api.getPublicCatalog.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
    const oldRequest = store.loadPublicCatalog({ force: true })
    const latestRequest = store.loadPublicCatalog({ force: true })
    latest.resolve({ ...catalog(), works: [] })
    await latestRequest
    old.resolve(catalog())
    await oldRequest
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(3)
    expect(store.works).toEqual([])
  })

  it('刷新失败保留公开内容和重试能力，首次失败则显示首载错误', async () => {
    api.getPublicCatalog.mockRejectedValueOnce(new Error('首次网络失败')).mockResolvedValueOnce(catalog()).mockRejectedValueOnce(new Error('刷新网络失败'))
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    expect(store.catalogLoaded).toBe(false)
    expect(store.loadError).toBe('首次网络失败')
    await store.loadPublicCatalog()
    const original = store.works.map((item) => item.id)
    await store.loadPublicCatalog({ force: true })
    expect(store.works.map((item) => item.id)).toEqual(original)
    expect(store.catalogLoaded).toBe(true)
    expect(store.loadError).toBe('')
    expect(store.catalogRefreshError).toBe('刷新网络失败')
    expect(store.loading).toBe(false)
    expect(store.catalogRefreshing).toBe(false)
  })

  it('保存作品草稿立即失效公开目录，保存前请求晚返回也不能重新展示旧作品', async () => {
    api.getPublicCatalog.mockResolvedValueOnce(catalog())
    const store = useMakeupToolStore()
    store.establishAccount({ id: demoArtists[0]!.userId, role: UserRole.PUBLISHER, status: AccountStatus.ACTIVE, phoneBound: true, createdAt: demoArtists[0]!.createdAt })
    await store.loadPublicCatalog()
    const old = deferred<ReturnType<typeof catalog>>()
    api.getPublicCatalog.mockReturnValueOnce(old.promise)
    const pending = store.loadPublicCatalog({ force: true })
    const draft = { ...demoWorks[0]!, status: ReviewStatus.DRAFT }
    api.savePublisherWork.mockResolvedValueOnce(draft)
    await store.saveWork(draft)
    old.resolve(catalog())
    await pending
    expect(store.works.some((item) => item.id === draft.id)).toBe(false)
    api.getPublicCatalog.mockResolvedValueOnce({ ...catalog(), works: [] })
    await store.loadPublicCatalog()
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(3)
    expect(store.works).toEqual([])
  })

  it('保存草稿打断首载时自动续起新目录，旧首载晚回不能留下空白或复活旧作品', async () => {
    const old = deferred<ReturnType<typeof catalog>>()
    api.getPublicCatalog.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ ...catalog(), works: [] })
    const store = useMakeupToolStore()
    store.establishAccount({ id: demoArtists[0]!.userId, role: UserRole.PUBLISHER, status: AccountStatus.ACTIVE, phoneBound: true, createdAt: demoArtists[0]!.createdAt })
    const initial = store.loadPublicCatalog()
    const draft = { ...demoWorks[0]!, status: ReviewStatus.DRAFT }
    api.savePublisherWork.mockResolvedValueOnce(draft)
    await store.saveWork(draft)
    old.resolve(catalog())
    await initial
    expect(api.getPublicCatalog).toHaveBeenCalledTimes(2)
    expect(store.catalogLoaded).toBe(true)
    expect(store.loading).toBe(false)
    expect(store.works).toEqual([])
  })

  it('管理身份不被缓慢审核队列阻塞，页面仍可等待并显示队列', async () => {
    const queue = deferred<unknown[]>()
    api.loginPublisher.mockResolvedValueOnce({ user: { id: 'admin-user', role: UserRole.ADMIN, status: AccountStatus.ACTIVE, phoneBound: true, createdAt: demoArtists[0]!.createdAt } })
    api.getModerationQueue.mockReturnValue(queue.promise)
    const store = useMakeupToolStore()
    await store.signInAsPublisher()
    expect(store.registered).toBe(true)
    expect(store.sessionRole).toBe(UserRole.ADMIN)
    expect(api.getModerationQueue).toHaveBeenCalledTimes(4)
    const pageLoad = store.loadModerationQueues()
    queue.resolve([])
    await pageLoad
    expect(store.pendingProfiles).toEqual([])
  })
})

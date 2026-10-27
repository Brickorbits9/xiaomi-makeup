import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, UserRole, type SessionUser } from '@makeup-tool/contracts'
import { useMakeupToolStore } from './makeupTool'
import { isRegistered } from '@/utils/authAccess'

const api = vi.hoisted(() => ({
  runtimeConfig: { isDemo: true, isApi: false, isCloud: false, allowAdminDemo: false },
  clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(), setPendingPhoneVerification: vi.fn(), hasSession: vi.fn(), getAccount: vi.fn(), bindAccountPhone: vi.fn(),
  getModerationQueue: vi.fn(), loginConsumer: vi.fn(), loginPublisher: vi.fn(), getPublisherProfile: vi.fn(), getPublisherWorks: vi.fn(),
}))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))
const at = '2026-10-11T00:00:00.000Z'
const user = (role = UserRole.CONSUMER, phoneBound = true): SessionUser => ({ id: 'verified-account', role, phoneBound, status: AccountStatus.ACTIVE, createdAt: at })
let storage: Map<string, unknown>
beforeEach(() => {
  vi.resetAllMocks(); api.runtimeConfig.isDemo = true; api.runtimeConfig.isApi = false; api.runtimeConfig.isCloud = false; api.runtimeConfig.allowAdminDemo = false
  storage = new Map()
  api.hasSession.mockReturnValue(true)
  api.hasPendingPhoneVerification.mockImplementation(() => storage.get('makeup-tool-pending-phone-verification-v1') === true)
  api.setPendingPhoneVerification.mockImplementation((pending) => pending ? storage.set('makeup-tool-pending-phone-verification-v1', true) : storage.delete('makeup-tool-pending-phone-verification-v1'))
  api.clearSession.mockImplementation(() => storage.delete('makeup-tool-pending-phone-verification-v1'))
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))), removeStorageSync: (key: string) => storage.delete(key), showToast: vi.fn(), showModal: vi.fn((options) => options.success?.({ confirm: false })) })
  setActivePinia(createPinia())
  api.getModerationQueue.mockResolvedValue([]); api.getPublisherProfile.mockResolvedValue(null); api.getPublisherWorks.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllGlobals() })

describe('客户端注册、可信身份与演示迁移', () => {
  it('选择客户端并登录后仍需手机号验证；普通输入号码只影响演示掩码，不授予管理员', async () => {
    const store = useMakeupToolStore(); store.hydrate()
    expect(store.registered).toBe(false)
    await store.signInForClient('consumer')
    expect(store.signedIn).toBe(true); expect(store.registered).toBe(false)
    store.bindPhoneDemo('13900001234')
    expect(store.registered).toBe(true); expect(isRegistered()).toBe(true)
    expect(store.sessionRole).toBe(UserRole.CONSUMER)
    store.signOut(); expect(store.registered).toBe(false); expect(isRegistered()).toBe(false)
  })

  it('游客无法变更收藏、偏好或反馈，原本的收藏和资料仍保留', async () => {
    storage.set('makeup-tool-favorites-v1', ['work-01'])
    const store = useMakeupToolStore(); store.hydrate()
    const area = store.activeAreaId
    store.toggleFavorite('work-01'); store.setActiveArea(store.config.areas.find((item) => item.id !== area)!.id)
    expect(store.favoriteIds).toEqual(['work-01']); expect(store.activeAreaId).toBe(area)
    await expect(store.parseMatchDemand('自然妆', false)).rejects.toThrow('必须先注册')
    await expect(store.report('APP' as never, undefined, 'OTHER' as never, '反馈')).rejects.toThrow('登录')
    expect(storage.get('makeup-tool-favorites-v1')).toEqual(['work-01'])
  })

  it('微信手机号服务返回的管理员覆盖原消费者端，回首页或重选客户端也不能降级', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    const store = useMakeupToolStore(); store.establishAccount(user(UserRole.CONSUMER, false), 'consumer')
    api.bindAccountPhone.mockResolvedValue(user(UserRole.ADMIN))
    await store.bindPhone('verified-phone-code', '13900001234')
    expect(api.bindAccountPhone).toHaveBeenCalledWith('verified-phone-code', '13900001234')
    expect(store.sessionRole).toBe(UserRole.ADMIN); expect(store.portalRole).toBe('admin')
    store.setPortalRole('consumer'); expect(store.portalRole).toBe('admin')
    await store.signInForClient('artist'); expect(store.portalRole).toBe('admin')
    expect(api.loginPublisher).not.toHaveBeenCalled()
  })

  it('消费者入口登录时后台返回ADMIN仍进入管理身份', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    api.loginConsumer.mockResolvedValue({ user: user(UserRole.ADMIN), token: 'verified-session' })
    const store = useMakeupToolStore(); await store.signInForClient('consumer')
    expect(store.registered).toBe(true); expect(store.portalRole).toBe('admin')
  })

  it('管理队列暂时失败不会注销已验证的管理身份，之后可在后台重试', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    api.loginPublisher.mockResolvedValue({ user: user(UserRole.ADMIN), token: 'verified-admin-session' })
    api.getModerationQueue.mockRejectedValue(new Error('审核列表暂不可用'))
    const store = useMakeupToolStore(); await store.signInForClient('artist')
    expect(store.registered).toBe(true); expect(store.portalRole).toBe('admin')
    await expect(store.loadModerationQueues()).rejects.toThrow('审核列表暂不可用')
  })

  it('绑定手机号中的旧响应不会替换退出后登录的新身份', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    let finish!: (value: SessionUser) => void
    api.bindAccountPhone.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const store = useMakeupToolStore(); store.establishAccount(user(UserRole.CONSUMER, false))
    const pending = expect(store.bindPhone('old-phone-code')).rejects.toThrow('账户已切换')
    store.signOut(); store.establishAccount({ ...user(), id: 'new-account' })
    finish(user(UserRole.ADMIN)); await pending
    expect(store.account?.id).toBe('new-account'); expect(store.portalRole).toBe('consumer')
  })

  it('号码登录即使有旧绑定也先锁定功能，成功核对授权号码后才开启', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    api.loginConsumer.mockResolvedValue({ user: user(), token: 'previously-bound-account' })
    const store = useMakeupToolStore(); await store.signInForClient('consumer', { verifyPhone: true })
    expect(store.signedIn).toBe(true); expect(store.phoneVerificationPending).toBe(true); expect(store.registered).toBe(false)
    await expect(store.createBooking({} as never)).rejects.toThrow('本次手机号验证')
    api.bindAccountPhone.mockResolvedValue(user())
    await store.bindPhone('verified-code', '13900001234')
    expect(store.registered).toBe(true); expect(store.phoneVerificationPending).toBe(false)
    expect(api.hasPendingPhoneVerification()).toBe(false)
  })

  it('本次号码核对失败清除半登录状态，无法返回页面绕过核对', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    api.loginConsumer.mockResolvedValue({ user: user(), token: 'previously-bound-account' })
    const store = useMakeupToolStore(); await store.signInForClient('consumer', { verifyPhone: true })
    api.bindAccountPhone.mockRejectedValue(new Error('授权手机号与填写的号码不一致'))
    await expect(store.bindPhone('mismatched-code', '13900001234')).rejects.toThrow('不一致')
    expect(store.signedIn).toBe(false); expect(store.registered).toBe(false); expect(store.account).toBeNull()
  })

  it('离开未完成登录页会取消晚响应，完成注册的原有效账号不会误退出', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    let finish!: (value: unknown) => void
    api.loginConsumer.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const store = useMakeupToolStore()
    const pending = expect(store.signInForClient('consumer', { verifyPhone: true })).rejects.toThrow('取消')
    expect(store.cancelLoginAttempt()).toBe(true)
    finish({ user: user(), token: 'late-login' }); await pending
    expect(store.signedIn).toBe(false); expect(store.account).toBeNull()
    store.establishAccount(user())
    expect(store.cancelLoginAttempt()).toBe(false); expect(store.registered).toBe(true)
  })

  it('退出后的Cloud冷启动不自动恢复账号，未完成号码验证也不能通过重启跳过', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isCloud = true
    api.hasSession.mockReturnValue(false)
    const store = useMakeupToolStore(); await store.restoreSession()
    expect(api.getAccount).not.toHaveBeenCalled(); expect(store.registered).toBe(false)
    api.hasSession.mockReturnValue(true)
    storage.set('makeup-tool-pending-phone-verification-v1', true)
    await store.restoreSession()
    expect(api.getAccount).not.toHaveBeenCalled(); expect(store.signedIn).toBe(false)
  })

  it('默认没有管理演示入口，旧管理演示会话退出但不删除任何履约记录', async () => {
    const store = useMakeupToolStore()
    expect(() => store.signInAsAdminDemo()).toThrow('未启用')
    api.runtimeConfig.allowAdminDemo = true
    store.signInAsAdminDemo(); store.bindPhoneDemo('13900001234')
    const saved = storage.get('makeup-tool-portals-v2') as { bookings: unknown[] }
    saved.bookings.push({ id: 'existing-booking', note: '保留记录' })
    storage.set('makeup-tool-portals-v2', saved)
    api.runtimeConfig.allowAdminDemo = false
    setActivePinia(createPinia()); const reopened = useMakeupToolStore(); reopened.hydrate()
    expect(reopened.signedIn).toBe(false); expect(reopened.account).toBeNull()
    expect((storage.get('makeup-tool-portals-v2') as { bookings: unknown[] }).bookings).toEqual([{ id: 'existing-booking', note: '保留记录' }])
  })

  it('身份过期回调清空私有状态，保留已有收藏', () => {
    const store = useMakeupToolStore(); store.establishAccount(user())
    store.favoriteIds = ['work-01']; store.notifications = [{ id: 'private-notification' } as never]
    const invalidate = api.setSessionInvalidationHandler.mock.calls.at(-1)![0]
    invalidate()
    expect(store.registered).toBe(false); expect(store.notifications).toEqual([]); expect(store.favoriteIds).toEqual(['work-01'])
  })
})

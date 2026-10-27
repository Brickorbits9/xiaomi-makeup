import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, UserRole, type AuthSession, type SessionUser } from '@makeup-tool/contracts'
import { demoArtists, demoWorks } from '@/data/seed'
import { useMakeupToolStore } from './makeupTool'

const api = vi.hoisted(() => ({
  runtimeConfig: { isBrowser: true, isCloud: true, isDemo: false, isApi: false, allowAdminDemo: false },
  clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), setPendingPhoneVerification: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), hasSession: vi.fn(),
  getAccount: vi.fn(), getModerationQueue: vi.fn(), getPublisherProfile: vi.fn(), getPublisherWorks: vi.fn(),
}))
const auth = vi.hoisted(() => ({ loginWebEmail: vi.fn(), loginWebPhone: vi.fn(), logoutWeb: vi.fn(), confirmWebPhoneChange: vi.fn() }))
const favorites = vi.hoisted(() => ({ getWebFavorites: vi.fn(), setWebFavorite: vi.fn(), importWebFavorites: vi.fn() }))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))
vi.mock('@/services/webAuth', () => auth)
vi.mock('@/services/favorites', () => favorites)
vi.mock('@/services/analytics', () => ({ trackPageView: vi.fn() }))
vi.mock('@/services/imageSources', () => ({ clearImageSourceCache: vi.fn() }))
let storage: Map<string, unknown>
const user = (id: string, role = UserRole.CONSUMER): SessionUser => ({ id, role, status: AccountStatus.ACTIVE, phoneBound: true, wechatBound: false, phoneMasked: '138****0000', createdAt: '2026-10-13T00:00:00Z' })
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(accept => { resolve = accept }); return { promise, resolve } }
beforeEach(() => {
  vi.resetAllMocks(); setActivePinia(createPinia()); storage = new Map()
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, value), removeStorageSync: (key: string) => storage.delete(key), showToast: vi.fn(), showModal: vi.fn(options => options.success?.({ confirm: false })) })
  auth.logoutWeb.mockResolvedValue(undefined); favorites.getWebFavorites.mockResolvedValue([])
  api.getModerationQueue.mockResolvedValue([]); api.getPublisherProfile.mockResolvedValue(null); api.getPublisherWorks.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllGlobals() })

describe('browser verified session and account-isolated favorites', () => {
  it('accepts verified email for all browser business gates without pretending a phone was verified', async () => {
    auth.loginWebEmail.mockResolvedValue({ token: 'cloud-session', user: { ...user('email-user'), phoneBound: false, phoneMasked: undefined, emailBound: true, emailMasked: 'te***@example.com' } })
    const store = useMakeupToolStore(); await store.signInWebEmail('test@example.com', '123456', 'consumer')
    expect(store.registered).toBe(true); expect(store.identityVerified).toBe(true); expect(store.account?.phoneBound).toBe(false)
    expect(() => store.assertAccount()).not.toThrow(); expect(() => store.setPortalRole('admin')).toThrow('权限')
    expect(auth.loginWebEmail).toHaveBeenCalledWith('test@example.com', '123456', UserRole.CONSUMER)
  })
  it('restores a trusted email-only administrator session and loads private queues', async () => {
    api.hasSession.mockReturnValue(true)
    api.getAccount.mockResolvedValue({ ...user('email-admin', UserRole.ADMIN), phoneBound: false, emailBound: true, emailMasked: 'ow***@example.com' })
    const store = useMakeupToolStore(); await store.restoreSession()
    expect(store.registered).toBe(true); expect(store.portalRole).toBe('admin')
    expect(api.getModerationQueue).toHaveBeenCalled()
  })
  it('retains an email-only account when adding its first phone number', async () => {
    const store = useMakeupToolStore(); store.establishAccount({ ...user('email-user'), phoneBound: false, emailBound: true })
    auth.confirmWebPhoneChange.mockResolvedValue({ ...user('email-user'), emailBound: true, phoneMasked: '139****0001' })
    await store.changeWebPhone('13900000001', '123456')
    expect(store.account?.id).toBe('email-user'); expect(store.account?.emailBound).toBe(true); expect(store.account?.phoneBound).toBe(true)
    expect(auth.logoutWeb).not.toHaveBeenCalled()
  })
  it('accepts only the server role, regardless of the submitted phone or client', async () => {
    auth.loginWebPhone.mockResolvedValue({ token: 'cloud-session', user: user('consumer') })
    const store = useMakeupToolStore()
    await store.signInWebPhone('18173388695', '123456', 'consumer')
    expect(store.registered).toBe(true); expect(store.sessionRole).toBe(UserRole.CONSUMER)
    expect(store.account?.wechatBound).toBe(false)
    expect(auth.loginWebPhone).toHaveBeenCalledWith('18173388695', '123456', UserRole.CONSUMER)
  })
  it('does not fake a successful login when the real identity service fails', async () => {
    auth.loginWebPhone.mockRejectedValue(new Error('验证码无效'))
    const store = useMakeupToolStore()
    await expect(store.signInWebPhone('13800000000', '123456', 'artist')).rejects.toThrow('验证码无效')
    expect(store.registered).toBe(false); expect(store.account).toBeNull()
  })
  it('ignores a login reply arriving after the user leaves and signs out', async () => {
    const response = deferred<AuthSession>(); auth.loginWebPhone.mockReturnValue(response.promise)
    const store = useMakeupToolStore(), pending = store.signInWebPhone('13800000000', '123456', 'consumer')
    await Promise.resolve(); await Promise.resolve()
    store.signOut()
    response.resolve({ token: 'cloud-session', user: user('late-user', UserRole.ADMIN) })
    await expect(pending).rejects.toThrow('登录流程已取消')
    expect(store.registered).toBe(false); expect(store.account).toBeNull()
  })
  it('preserves the business account when changing phone and accepts server permission demotion', async () => {
    const store = useMakeupToolStore(); store.establishAccount(user('same-id', UserRole.ADMIN))
    store.favoriteIds = ['my-work']; store.bookings = []
    auth.confirmWebPhoneChange.mockResolvedValue({ ...user('same-id'), phoneMasked: '139****0001' })
    await store.changeWebPhone('13900000001', '123456')
    expect(store.account?.id).toBe('same-id'); expect(store.account?.phoneMasked).toBe('139****0001')
    expect(store.sessionRole).toBe(UserRole.CONSUMER); expect(store.favoriteIds).toEqual(['my-work'])
    expect(api.clearSession).not.toHaveBeenCalled(); expect(auth.logoutWeb).not.toHaveBeenCalled()
  })
  it('retains the old account and phone when a phone change fails', async () => {
    const store = useMakeupToolStore(); store.establishAccount(user('same-id'))
    auth.confirmWebPhoneChange.mockRejectedValue(new Error('新号码已绑定其他账户'))
    await expect(store.changeWebPhone('13900000001', '123456')).rejects.toThrow('新号码已绑定其他账户')
    expect(store.account?.id).toBe('same-id'); expect(store.account?.phoneMasked).toBe('138****0000')
    expect(store.registered).toBe(true)
  })
  it('keeps old device favorites unassigned until the user explicitly confirms', async () => {
    storage.set('makeup-tool-favorites-v1', ['old-work'])
    const store = useMakeupToolStore(); store.hydrate(); store.establishAccount(user('a'))
    expect(store.favoriteIds).toEqual([]); expect(store.legacyFavoritesPending).toBe(true)
    await store.importLegacyFavorites()
    expect(favorites.importWebFavorites).not.toHaveBeenCalled()
    expect(storage.get('makeup-tool-favorites-v1')).toEqual(['old-work'])
  })
  it('clears favorites on logout and discards the old account load reply', async () => {
    const response = deferred<string[]>(); favorites.getWebFavorites.mockReturnValue(response.promise)
    const store = useMakeupToolStore(); store.establishAccount(user('a'))
    store.favoriteIds = ['current-work']; const pending = store.loadAccountFavorites()
    store.signOut(); store.establishAccount(user('b')); response.resolve(['private-work-a']); await pending
    expect(store.favoriteIds).toEqual([])
  })
  it('rolls back a failed cloud save without corrupting the preserved device list', async () => {
    favorites.setWebFavorite.mockRejectedValue(new Error('网络中断'))
    storage.set('makeup-tool-favorites-v1', ['old-work'])
    const store = useMakeupToolStore(); store.establishAccount(user('a'))
    store.artists = JSON.parse(JSON.stringify(demoArtists)); store.works = JSON.parse(JSON.stringify(demoWorks))
    const id = store.publicWorks[0]!.id
    await store.toggleFavorite(id)
    expect(store.favoriteIds).toEqual([]); expect(storage.get('makeup-tool-favorites-v1')).toEqual(['old-work'])
  })
})

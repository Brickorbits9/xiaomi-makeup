import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, UserRole, type SessionUser } from '@makeup-tool/contracts'
import { useMakeupToolStore } from './makeupTool'

const api = vi.hoisted(() => ({ runtimeConfig: { isDemo: true, isApi: false, isCloud: false }, clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), setPendingPhoneVerification: vi.fn(), saveAccountPersonalProfile: vi.fn() }))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))
const profile = { gender: 'female' as const, nickname: '小林的妆造手记', avatar: '/static/avatars/sage.svg', bio: '喜欢自然妆，也喜欢记录生活。' }
const user = (id: string): SessionUser => ({ id, role: UserRole.CONSUMER, status: AccountStatus.ACTIVE, createdAt: '2026-10-09T00:00:00Z', phoneBound: true })
let storage: Map<string, unknown>
beforeEach(() => {
  api.runtimeConfig.isDemo = true; api.runtimeConfig.isApi = false
  vi.resetAllMocks(); storage = new Map()
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))), removeStorageSync: (key: string) => storage.delete(key), showToast: vi.fn() })
  setActivePinia(createPinia())
})
afterEach(() => { vi.unstubAllGlobals() })

describe('个人账号资料', () => {
  it('未绑定时不能保存，非法头像和超大本机头像不会写入', async () => {
    const store = useMakeupToolStore(); await store.signInAsConsumer()
    await expect(store.savePersonalProfile(profile)).rejects.toThrow('手机号')
    store.bindPhoneDemo('13800000000')
    await expect(store.savePersonalProfile({ ...profile, avatar: 'javascript:alert(1)' })).rejects.toThrow('头像')
    await expect(store.savePersonalProfile({ ...profile, avatar: 'data:image/jpeg;base64,' + 'A'.repeat(300_000) })).rejects.toThrow('较大')
    expect(store.account?.personalProfile).toBeUndefined()
  })

  it('退出后重新进入和重启保留个人资料，切换身份不串账号', async () => {
    const store = useMakeupToolStore(); store.hydrate(); await store.signInAsConsumer(); store.bindPhoneDemo('13800000000')
    const artistBefore = JSON.stringify(store.artists[0])
    await store.savePersonalProfile(profile)
    store.signOut(); expect(store.account).toBeNull()
    await store.signInAsPublisher(); expect(store.account?.personalProfile?.gender).toBe('female'); expect(store.account?.personalProfile?.nickname).not.toBe(profile.nickname)
    expect(JSON.stringify(store.artists[0])).toBe(artistBefore)
    await store.signInAsConsumer(); expect(store.account?.personalProfile?.nickname).toBe(profile.nickname)
    setActivePinia(createPinia()); const reopened = useMakeupToolStore(); reopened.hydrate()
    expect(reopened.account?.personalProfile?.avatar).toBe(profile.avatar)
  })

  it('真实模式保存中的旧响应不能给新账号填入个人资料', async () => {
    api.runtimeConfig.isDemo = false; api.runtimeConfig.isApi = true
    let resolve!: (value: SessionUser) => void
    api.saveAccountPersonalProfile.mockReturnValue(new Promise<SessionUser>((accept) => { resolve = accept }))
    const store = useMakeupToolStore(); store.establishAccount(user('account-a'))
    const pending = store.savePersonalProfile(profile)
    store.signOut(); store.establishAccount(user('account-b'))
    resolve({ ...user('account-a'), personalProfile: { ...profile, updatedAt: '2026-10-09T02:00:00Z' } })
    await expect(pending).rejects.toThrow('切换')
    expect(store.account?.id).toBe('account-b'); expect(store.account?.personalProfile).toBeUndefined()
  })

  it('本机存储失败时不会假装保存或替换当前资料', async () => {
    const store = useMakeupToolStore(); await store.signInAsConsumer(); store.bindPhoneDemo('13800000000')
    vi.stubGlobal('uni', { ...uni, setStorageSync: () => { throw new Error('storage limit') } })
    await expect(store.savePersonalProfile(profile)).rejects.toThrow('保存失败')
    expect(store.account?.personalProfile).toBeUndefined()
  })

  it('同账号较旧的身份恢复响应不覆盖刚保存的资料，新账号不会继承', () => {
    const store = useMakeupToolStore()
    store.establishAccount({ ...user('account-a'), personalProfile: { ...profile, updatedAt: '2026-10-09T02:00:00Z' } })
    store.establishAccount({ ...user('account-a'), personalProfile: { ...profile, nickname: '旧昵称', updatedAt: '2026-10-09T01:00:00Z' } })
    expect(store.account?.personalProfile?.nickname).toBe(profile.nickname)
    store.establishAccount(user('account-b')); expect(store.account?.personalProfile).toBeUndefined()
  })
})

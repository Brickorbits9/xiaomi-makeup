import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, ReviewStatus, UserRole, type AppConfig, type ArtistProfile, type ArtistProfileInput, type MakeupDemand, type Work } from '@makeup-tool/contracts'
import { useMakeupToolStore } from './makeupTool'

const api = vi.hoisted(() => ({
  runtimeConfig: { isDemo: false, isApi: true, isCloud: false },
  createFeedback: vi.fn(), clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), setPendingPhoneVerification: vi.fn(), deletePublisherWork: vi.fn(),
  getModerationQueue: vi.fn(), getPublicCatalog: vi.fn(), getPublisherProfile: vi.fn(),
  getPublisherWorks: vi.fn(), loginPublisher: vi.fn(), moderate: vi.fn(),
  parseAssistantDemand: vi.fn(), savePublisherProfile: vi.fn(), savePublisherWork: vi.fn(),
  submitPublisherProfile: vi.fn(), submitPublisherWork: vi.fn(),
}))
vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), ...api }))

const timestamp = '2026-10-08T08:00:00.000Z'
const config: AppConfig = {
  id: 'main', defaultAreaId: 'sysu-zhuhai', areas: [
    { id: 'sysu-zhuhai', name: '测试大学城', shortName: '大学城', city: '测试', enabled: true },
    { id: 'elsewhere', name: '其他地区', shortName: '其他', city: '测试', enabled: true },
  ], styleTags: ['日常妆'], sceneTags: ['写真拍摄'], priceRanges: [], supportNotice: '', updatedAt: timestamp,
}

function artist(id = 'artist-public'): ArtistProfile {
  return {
    id, userId: `user-${id}`, displayName: '测试化妆师', avatar: '/avatar.jpg', bio: '仅供测试的化妆师资料。',
    areaIds: ['sysu-zhuhai'], styles: ['日常妆'], scenes: ['写真拍摄'], referencePrice: 200,
    services: [{ id: `service-${id}`, name: '写真妆', description: '基础妆面', referencePrice: 200, priceUnit: '人' }],
    serviceNotes: '', contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false },
    publicContact: { wechatId: 'authorized_wechat' }, status: ReviewStatus.APPROVED, disabled: false,
    isDemo: false, createdAt: timestamp, updatedAt: timestamp,
  }
}
function work(id = 'work-public', artistId = 'artist-public'): Work {
  return {
    id, artistId, image: '/work.jpg', title: '测试写真妆', description: '仅供测试的公开作品。', tags: [],
    style: '日常妆', scene: '写真拍摄', areaId: 'sysu-zhuhai', referencePrice: 200,
    status: ReviewStatus.APPROVED, rightsConfirmed: true, isDemo: false, createdAt: timestamp, updatedAt: timestamp,
  }
}
const demand: MakeupDemand = { areaId: 'sysu-zhuhai', scene: '写真拍摄', style: '日常妆', budgetPerPerson: 300, people: 1, notes: '' }
const emptyDraft: ArtistProfileInput = { serviceGenderScope: 'same_gender',
  displayName: '', avatar: '', bio: '', areaIds: [], styles: [], scenes: [], referencePrice: 0,
  services: [], serviceNotes: '', contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false },
}
let storage: Map<string, unknown>

beforeEach(() => {
  vi.resetAllMocks()
  api.runtimeConfig.isDemo = false
  storage = new Map()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))),
    removeStorageSync: (key: string) => storage.delete(key),
    showToast: vi.fn(),
    showModal: vi.fn((options) => options.success?.({ confirm: false, cancel: true })),
  })
  setActivePinia(createPinia())
  api.getPublicCatalog.mockResolvedValue({ config, artists: [artist()], works: [work()] })
  api.loginPublisher.mockResolvedValue({ token: 'test-session', user: { id: 'publisher', role: UserRole.PUBLISHER, status: AccountStatus.ACTIVE, createdAt: timestamp, phoneBound: true, personalProfile: { gender: 'female', nickname: '测试用户', avatar: '', bio: '', updatedAt: timestamp } } })
  api.getPublisherProfile.mockResolvedValue(null)
  api.getPublisherWorks.mockResolvedValue([])
})

describe('真实模式公开目录与工作区', () => {
  it('仅在公开结果展示已开放校园，旧缓存记录保留且不会被全部地区筛选带回', async () => {
    const closedArtist = { ...artist('closed-artist'), areaIds: ['sysu-guangzhou-south'] }
    const scnuArtist = { ...artist('scnu-artist'), areaIds: ['scnu-gz-university-town'] }
    const closedWork = { ...work('closed-work', closedArtist.id), areaId: 'sysu-guangzhou-south' }
    const staleWork = { ...work('stale-work'), areaId: 'gdu-town' }
    const scnuWork = { ...work('scnu-work', scnuArtist.id), areaId: 'scnu-gz-university-town' }
    api.getPublicCatalog.mockResolvedValue({ config, artists: [artist(), scnuArtist, closedArtist], works: [work(), scnuWork, closedWork, staleWork] })
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    expect(store.publicArtists.map(item => item.id)).toEqual(['artist-public', 'scnu-artist'])
    expect(store.publicWorks.map(item => item.id)).toEqual(['work-public', 'scnu-work'])
    expect(store.filteredWorks({ query: '', areaId: '', style: '', scene: '' }).map(item => item.id)).toEqual(['work-public', 'scnu-work'])
    expect(store.artists.map(item => item.id)).toContain('closed-artist')
    expect(store.works.map(item => item.id)).toContain('closed-work')
  })

  it('保留后端授权的公开联系人，同时不把空 contacts 重算为无联系方式', async () => {
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    expect(store.getPublicArtist('artist-public')?.publicContact).toEqual({ wechatId: 'authorized_wechat' })
    expect(store.getPublicArtist('artist-public')?.contacts).toEqual({ wechatId: '', phone: '', showWechat: false, showPhone: false })
  })

  it('登录的私有资料和私有作品不混入游客公开目录', async () => {
    const privateProfile = { ...artist(), userId: 'publisher', contacts: { wechatId: 'private_only', phone: '13800000000', showWechat: false, showPhone: false }, publicContact: undefined }
    api.getPublisherProfile.mockResolvedValue(privateProfile)
    api.getPublisherWorks.mockResolvedValue([work('work-private')])
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    await store.signInAsPublisher()
    expect(store.currentPublisher?.contacts.wechatId).toBe('private_only')
    expect(store.publisherWorks.map((item) => item.id)).toEqual(['work-private'])
    expect(store.getPublicArtist('artist-public')?.publicContact).toEqual({ wechatId: 'authorized_wechat' })
    expect(store.publicWorks.map((item) => item.id)).toEqual(['work-public'])

    const savedProfile = { ...privateProfile, status: ReviewStatus.DRAFT }
    api.savePublisherProfile.mockResolvedValue(savedProfile)
    await store.saveProfile(emptyDraft)
    api.savePublisherWork.mockResolvedValue({ ...work('work-new-private'), status: ReviewStatus.DRAFT })
    await store.saveWork(work('work-new-private'))
    expect(store.currentPublisher?.status).toBe(ReviewStatus.DRAFT)
    // 已公开资料一旦被保存为草稿，本设备也立即撤下其旧公开版本。
    expect(store.publicArtists).toEqual([])
    expect(store.publicWorks).toEqual([])
    expect(store.publisherWorks.map((item) => item.id)).toContain('work-new-private')
  })

  it('新发布者无资料仍可登录并保存空草稿，不借用演示发布者', async () => {
    const store = useMakeupToolStore()
    await store.signInAsPublisher()
    expect(store.signedIn).toBe(true)
    expect(store.currentPublisher).toBeUndefined()
    expect(store.publisherWorks).toEqual([])
    api.savePublisherProfile.mockResolvedValue({ ...artist('new-publisher'), userId: 'publisher', ...emptyDraft, status: ReviewStatus.DRAFT, publicContact: undefined })
    await store.saveProfile(emptyDraft)
    expect(api.savePublisherProfile).toHaveBeenCalledWith(emptyDraft)
    expect(store.currentPublisher?.id).toBe('new-publisher')
    expect(store.currentPublisher?.status).toBe(ReviewStatus.DRAFT)
    expect(store.publicArtists).toEqual([])
  })

  it('工作区加载失败时回滚登录并清空私有状态', async () => {
    const store = useMakeupToolStore()
    api.getPublisherProfile.mockResolvedValue(artist())
    await store.signInAsPublisher()
    api.getPublisherWorks.mockRejectedValue(new Error('工作区暂不可用'))
    await expect(store.signInAsPublisher()).rejects.toThrow('工作区暂不可用')
    expect(store.signedIn).toBe(false)
    expect(store.currentPublisher).toBeUndefined()
    expect(store.publisherWorks).toEqual([])
    expect(api.clearSession).toHaveBeenCalledOnce()
  })

  it('管理员私有队列不覆盖游客目录，退出后队列清空', async () => {
    api.loginPublisher.mockResolvedValue({ token: 'admin-session', user: { id: 'admin', role: UserRole.ADMIN, status: AccountStatus.ACTIVE, createdAt: timestamp, phoneBound: true, personalProfile: { gender: 'female', nickname: '测试用户', avatar: '', bio: '', updatedAt: timestamp } } })
    const pending = { ...artist('pending'), status: ReviewStatus.PENDING }
    const managed = { ...artist(), contacts: { wechatId: 'admin_private', phone: '', showWechat: false, showPhone: false }, publicContact: undefined }
    api.getModerationQueue.mockImplementation(async (target: string) => target === 'profiles' ? [pending] : target === 'publishers' ? [managed] : [])
    const store = useMakeupToolStore()
    await store.loadPublicCatalog()
    await store.signInAsPublisher()
    // The destination management page owns its loading/retry state.
    await store.loadModerationQueues()
    expect(store.pendingProfiles.map((item) => item.id)).toEqual(['pending'])
    expect(store.managedPublishers).toHaveLength(2)
    expect(store.publicArtists).toHaveLength(1)
    expect(store.getPublicArtist('artist-public')?.publicContact).toEqual({ wechatId: 'authorized_wechat' })
    store.signOut()
    expect(store.pendingProfiles).toEqual([])
    expect(store.managedPublishers).toEqual([])
    expect(store.publicArtists).toHaveLength(1)
  })
})

describe('匹配反馈仅当前设备有效', () => {
  const register = (store: ReturnType<typeof useMakeupToolStore>) => store.establishAccount({ id: 'feedback-user', role: UserRole.CONSUMER, status: AccountStatus.ACTIVE, createdAt: timestamp, phoneBound: true })
  it('同会话相同候选的偏好与联系意向分别去重，并允许修改偏好', async () => {
    const store = useMakeupToolStore()
    register(store)
    await store.loadPublicCatalog()
    store.recordMatchFeedback('session', demand, 'artist-public', 'suitable')
    store.recordMatchFeedback('session', demand, 'artist-public', 'suitable')
    expect(store.matchFeedback).toHaveLength(1)
    expect(store.matchFeedbackSummary.suitable).toBe(1)
    store.recordMatchFeedback('session', demand, 'artist-public', 'not_suitable', 'budget')
    expect(store.matchFeedback).toHaveLength(1)
    expect(store.matchFeedbackSummary.suitable).toBe(0)
    expect(store.matchFeedbackSummary.unsuitable).toBe(1)
    store.recordMatchFeedback('session', demand, 'artist-public', 'contact_intent')
    store.recordMatchFeedback('session', demand, 'artist-public', 'contact_intent')
    expect(store.matchFeedback).toHaveLength(2)
    expect(store.matchFeedbackSummary.contactIntent).toBe(1)
    expect(store.matchFeedbackSummary.reasons).toEqual({ budget: 1 })
    expect(storage.get('makeup-tool-match-feedback-v1')).toEqual(store.matchFeedback)
    expect(api.createFeedback).not.toHaveBeenCalled()
  })

  it('忽略不存在、不符合当前需求或没有会话的候选反馈', async () => {
    api.getPublicCatalog.mockResolvedValue({ config, artists: [artist(), { ...artist('artist-elsewhere'), areaIds: ['elsewhere'] }], works: [work()] })
    const store = useMakeupToolStore()
    register(store)
    await store.loadPublicCatalog()
    store.recordMatchFeedback('session', demand, 'missing', 'suitable')
    store.recordMatchFeedback('session', demand, 'artist-elsewhere', 'suitable')
    store.recordMatchFeedback('', demand, 'artist-public', 'suitable')
    expect(store.matchFeedback).toEqual([])
    expect(storage.has('makeup-tool-match-feedback-v1')).toBe(false)
  })

  it('重启读取当前设备反馈，清除后不再留下偏好或统计', async () => {
    const store = useMakeupToolStore()
    register(store)
    await store.loadPublicCatalog()
    store.recordMatchFeedback('session', demand, 'artist-public', 'suitable')
    setActivePinia(createPinia())
    const restarted = useMakeupToolStore()
    restarted.hydrate()
    expect(restarted.matchFeedbackSummary.suitable).toBe(1)
    register(restarted)
    restarted.clearMatchFeedback()
    expect(restarted.matchFeedback).toEqual([])
    expect(restarted.matchFeedbackSummary.sessions).toBe(0)
    expect(storage.has('makeup-tool-match-feedback-v1')).toBe(false)
    expect(api.createFeedback).not.toHaveBeenCalled()
  })
})


describe('public campus configuration refresh', () => {
  it('normalizes a legacy remote config to the five campuses and disables former regions', async () => {
    const store = useMakeupToolStore()
    await store.loadPublicCatalog({ force: true })
    expect(store.config.areas.slice(0, 5).map(area => area.id)).toEqual(['sysu-zhuhai', 'scnu-gz-university-town', 'sysu-guangzhou-south', 'sysu-guangzhou-north', 'sysu-shenzhen'])
    expect(store.config.areas.filter(area => area.enabled).map(area => area.id)).toEqual(['sysu-zhuhai', 'scnu-gz-university-town'])
    expect(store.config.areas.find(area => area.id === 'elsewhere')?.enabled).toBe(false)
  })
})

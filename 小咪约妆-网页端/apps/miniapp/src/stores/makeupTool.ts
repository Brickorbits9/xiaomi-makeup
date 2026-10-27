import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  AccountStatus,
  FeedbackStatus,
  ReviewStatus,
  UserRole,
  type ArtistProfile,
  type ArtistProfileInput,
  type MakeupDemand,
  type MatchFeedback,
  type MatchFeedbackReason,
  type FeedbackReason,
  type FeedbackReport,
  type FeedbackTargetType,
  type Work,
  type WorkFilters,
  type WorkInput,
} from '@makeup-tool/contracts'
import { demandSignature, filterWorks, isPublicArtist, normalizeMakeupDemand, rankMakeupCandidates, summarizeMatchFeedback, toDisplayArtist, toggleFavoriteIds, validateArtistProfile, validateWork, isGender, isServiceGenderScope, getServiceAreaError, normalizeCampusPilotConfig, isEnabledCampusArea } from '@makeup-tool/validation'
import { demoArtists, demoConfig, demoReports, demoWorks } from '@/data/seed'
import { createPortalState } from './portal'
import { clearDemandHandoffs } from '@/utils/demandHandoff'
import { configureAuthAccess, requireRegisteredAction, type LoginIntent } from '@/utils/authAccess'
import { confirmWebPhoneChange, loginWebEmail, loginWebPhone, logoutWeb } from '@/services/webAuth'
import { trackPageView } from '@/services/analytics'
import { getWebFavorites, importWebFavorites, setWebFavorite } from '@/services/favorites'
import { clearImageSourceCache } from '@/services/imageSources'
import {
  createFeedback,
  clearSession,
  deletePublisherWork,
  getModerationQueue,
  getPublicCatalog,
  getPublisherProfile,
  getPublisherWorks,
  loginPublisher,
  getAccount,
  hasSession,
  hasPendingPhoneVerification,
  moderate,
  parseAssistantDemand,
  runtimeConfig,
  setSessionInvalidationHandler,
  savePublisherProfile,
  savePublisherWork,
  submitPublisherProfile,
  submitPublisherWork,
} from '@/services/api'

const STORAGE_KEY = 'makeup-tool-demo-state-v1'
const FAVORITES_KEY = 'makeup-tool-favorites-v1'
const MATCH_FEEDBACK_KEY = 'makeup-tool-match-feedback-v1'
const CATALOG_FRESH_MS = 10_000
const LEGACY_STORAGE_KEYS = ['yizhimi-makeup-demo-state-v1', 'aphro-demo-state-v1']

interface PersistedState {
  version: 1
  activeAreaId: string
  artists: ArtistProfile[]
  works: Work[]
  reports: FeedbackReport[]
  signedIn: boolean
  sessionRole: UserRole
  currentPublisherId: string
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const now = () => new Date().toISOString()
function safeMatchFeedback(value: unknown): MatchFeedback[] {
  return Array.isArray(value) ? value.filter((item): item is MatchFeedback => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.sessionId === 'string' && typeof item.artistId === 'string' && typeof item.demandSignature === 'string' && typeof item.createdAt === 'string' && ['suitable', 'not_suitable', 'contact_intent'].includes(item.kind) && (item.reason === undefined || ['budget', 'style', 'location', 'service', 'other'].includes(item.reason))).slice(-200) : []
}

export const useMakeupToolStore = defineStore('makeupTool', () => {
  let pendingWebLogout: Promise<void> = Promise.resolve()
  const config = ref(clone(demoConfig))
  const artists = ref<ArtistProfile[]>(runtimeConfig.isDemo ? clone(demoArtists) : [])
  const works = ref<Work[]>(runtimeConfig.isDemo ? clone(demoWorks) : [])
  const reports = ref<FeedbackReport[]>(runtimeConfig.isDemo ? clone(demoReports) : [])
  const privateProfile = ref<ArtistProfile | null>(null)
  const privateWorks = ref<Work[]>([])
  const moderationArtists = ref<ArtistProfile[]>([])
  const moderationWorks = ref<Work[]>([])
  const matchFeedback = ref<MatchFeedback[]>([])
  const matchFeedbackSummary = computed(() => summarizeMatchFeedback(matchFeedback.value))
  const activeAreaId = ref(config.value.defaultAreaId)
  const signedIn = ref(false)
  const sessionRole = ref(UserRole.CONSUMER)
  const currentPublisherId = ref('artist-pending')
  let loginAttemptRevision = 0
  const portal = createPortalState({ signedIn, sessionRole, currentPublisherId, artists, works, config, onPersist: persist, refreshPublicCatalog: () => loadPublicCatalog({ force: true }) })
  watch(() =>
  {
    const account = portal.account.value
    return account ? `${account.id}:${account.role}:${Boolean(account.phoneBound)}:${Boolean(account.emailBound)}:${account.status}` : ''
  }, clearDemandHandoffs, { flush: 'sync' })
  configureAuthAccess(() => ({ registered: Boolean(portal.registered.value), role: sessionRole.value }))
  setSessionInvalidationHandler(signOut)
  const hydrated = ref(false)
  const loading = ref(false)
  const catalogLoaded = ref(runtimeConfig.isDemo)
  const loadError = ref('')
  const catalogRefreshing = ref(false)
  const catalogRefreshError = ref('')
  let catalogFreshUntil = 0
  let catalogRevision = 0
  let catalogRequest: Promise<void> | undefined
  let moderationLoadRevision = 0
  const favoriteIds = ref<string[]>([])
  const favoritesLoading = ref(false), favoritesError = ref(''), legacyFavoriteIds = ref<string[]>([])
  const importingFavorites = ref(false)
  let favoriteRevision = 0
  let favoriteTail: Promise<void> = Promise.resolve()
  const pendingFavorites = new Set<string>()
  const cloudFavorites = () => runtimeConfig.isCloud && runtimeConfig.isBrowser && !runtimeConfig.isDemo
  const legacyFavoritesPending = computed(() => Boolean(cloudFavorites() && portal.registered.value && legacyFavoriteIds.value.length && !uni.getStorageSync(`makeup-tool-favorites-imported:${portal.account.value?.id || ''}`)))
  const discoveryPreset = ref<Partial<WorkFilters>>({})

  const activeArea = computed(() => config.value.areas.find((area) => area.id === activeAreaId.value) ?? config.value.areas[0])
  const publicArtists = computed(() => artists.value.filter(isPublicArtist).filter(artist => artist.areaIds.some(isEnabledCampusArea)).map(toDisplayArtist))
  const publicWorks = computed(() => filterWorks(works.value, publicArtists.value, { query: '', areaId: '', style: '', scene: '' }).filter(work => isEnabledCampusArea(work.areaId)))
  const currentPublisher = computed(() => {
    if (!signedIn.value || ![UserRole.PUBLISHER, UserRole.ADMIN].includes(sessionRole.value)) return undefined
    const profile = runtimeConfig.isDemo ? artists.value.find(artist => artist.id === currentPublisherId.value) : privateProfile.value ?? undefined
    if (!profile || profile.userId !== portal.account.value?.id) return undefined
    const gender = portal.account.value?.personalProfile?.gender
    if (runtimeConfig.isDemo) { if (isGender(gender)) profile.gender = gender; else delete profile.gender; return profile }
    const result = { ...profile }; delete result.gender; return { ...result, ...(isGender(gender) ? { gender } : {}) }
  })
  const publisherWorks = computed(() => signedIn.value && [UserRole.PUBLISHER, UserRole.ADMIN].includes(sessionRole.value) ? runtimeConfig.isDemo ? works.value.filter((work) => work.artistId === currentPublisherId.value) : privateWorks.value : [])
  const pendingProfiles = computed(() => (runtimeConfig.isDemo ? artists.value : moderationArtists.value).filter((artist) => artist.status === ReviewStatus.PENDING))
  const pendingWorks = computed(() => (runtimeConfig.isDemo ? works.value : moderationWorks.value).filter((work) => work.status === ReviewStatus.PENDING))
  const pendingReports = computed(() => reports.value.filter((report) => report.status === FeedbackStatus.PENDING))
  const managedPublishers = computed(() => (runtimeConfig.isDemo ? artists.value : moderationArtists.value).filter((artist) => artist.status !== ReviewStatus.DRAFT))
  const favoriteWorks = computed(() => publicWorks.value.filter((work) => favoriteIds.value.includes(work.id)))

  function persist() {
    if (!runtimeConfig.isDemo) return
    const state: PersistedState = { version: 1, activeAreaId: activeAreaId.value, artists: artists.value, works: works.value, reports: reports.value, signedIn: signedIn.value, sessionRole: sessionRole.value, currentPublisherId: currentPublisherId.value }
    uni.setStorageSync(STORAGE_KEY, state)
  }

  function hydrate() {
    if (hydrated.value) return
    const savedFavorites = uni.getStorageSync(FAVORITES_KEY) as string[] | ''
    if (Array.isArray(savedFavorites)) {
      const ids = [...new Set(savedFavorites.filter((id) => typeof id === 'string'))]
      if (cloudFavorites()) legacyFavoriteIds.value = ids
      else favoriteIds.value = ids
    }
    // Keep legacy device feedback intact; new cloud accounts use their own local partition.
    if (!cloudFavorites()) matchFeedback.value = safeMatchFeedback(uni.getStorageSync(MATCH_FEEDBACK_KEY))
    if (!runtimeConfig.isDemo) { hydrated.value = true; return }
    try {
      const saved = uni.getStorageSync(STORAGE_KEY) as PersistedState | ''
      if (saved && saved.version === 1 && Array.isArray(saved.artists) && Array.isArray(saved.works)) {
        activeAreaId.value = config.value.areas.some(area => area.enabled && area.id === saved.activeAreaId) ? saved.activeAreaId : config.value.defaultAreaId
        artists.value = saved.artists
        // 修复旧演示缓存中的团体项目计费单位，保留用户已保存的其他内容。
        for (const artist of artists.value.filter((item) => item.isDemo)) {
          const group = artist.services.find((item) => item.id === 'stage-group' && item.description === '每人参考价，人数需另行确认')
          if (group?.priceUnit === '次') group.priceUnit = '人'
        }
        works.value = saved.works
        reports.value = saved.reports ?? []
        signedIn.value = saved.signedIn
        sessionRole.value = saved.sessionRole
        currentPublisherId.value = saved.currentPublisherId
      }
      // 旧产品演示缓存结构不兼容；保留原 key，不删除、不覆盖，避免误伤升级前数据。
      void LEGACY_STORAGE_KEYS.some((key) => Boolean(uni.getStorageSync(key)))
    } catch {
      uni.removeStorageSync(STORAGE_KEY)
    } finally { portal.hydratePortal(); if (hasPendingPhoneVerification()) signOut(); hydrated.value = true }
  }

  function invalidatePublicCatalog() {
    const restartInitialLoad = Boolean(catalogRequest) && !catalogLoaded.value
    catalogRevision++
    catalogFreshUntil = 0
    catalogRequest = undefined
    loading.value = false
    catalogRefreshing.value = false
    if (restartInitialLoad) void loadPublicCatalog({ force: true })
  }
  function loadPublicCatalog(options: unknown = {}): Promise<void> {
    // uni action handlers can forward a native tap event. Only an explicit
    // force:true option may bypass the short public refresh interval.
    const force = Boolean(options && typeof options === 'object' && 'force' in options && options.force === true)
    if (runtimeConfig.isDemo) return Promise.resolve()
    if (!force && catalogRequest) return catalogRequest
    if (!force && catalogLoaded.value && Date.now() < catalogFreshUntil) return Promise.resolve()
    const revision = ++catalogRevision
    // Existing photography stays visible during revalidation. Only a genuinely
    // empty first load owns the full-page loading/error state.
    loading.value = !catalogLoaded.value
    catalogRefreshing.value = catalogLoaded.value
    loadError.value = ''
    catalogRefreshError.value = ''
    const request = (async () => {
      try {
        const catalog = await getPublicCatalog(force)
        if (revision !== catalogRevision) return
        if (!catalog?.config?.areas || !Array.isArray(catalog.artists) || !Array.isArray(catalog.works)) throw new Error('公开目录响应格式不正确')
        config.value = normalizeCampusPilotConfig(catalog.config)
        artists.value = catalog.artists
        works.value = catalog.works
        catalogLoaded.value = true
        catalogFreshUntil = Date.now() + CATALOG_FRESH_MS
        if (!config.value.areas.some((area) => area.enabled && area.id === activeAreaId.value)) activeAreaId.value = config.value.defaultAreaId
      } catch (error) {
        if (revision !== catalogRevision) return
        const message = error instanceof Error ? error.message : '加载失败，请稍后重试'
        if (catalogLoaded.value) catalogRefreshError.value = message
        else loadError.value = message
      } finally {
        if (revision === catalogRevision) { loading.value = false; catalogRefreshing.value = false; catalogRequest = undefined }
      }
    })()
    catalogRequest = request
    return request
  }

  function resetDemo() {
    config.value = clone(demoConfig); artists.value = clone(demoArtists); works.value = clone(demoWorks); reports.value = clone(demoReports)
    activeAreaId.value = config.value.defaultAreaId; signedIn.value = false; sessionRole.value = UserRole.CONSUMER; currentPublisherId.value = 'artist-pending'; portal.resetPortal(); persist()
  }

  function setActiveArea(id: string) { if (!requireRegisteredAction()) return; if (config.value.areas.some((area) => area.id === id && area.enabled)) { activeAreaId.value = id; persist() } }
  function getPublicArtist(id: string) { return publicArtists.value.find((artist) => artist.id === id) }
  function getPublicWork(id: string) { return publicWorks.value.find((work) => work.id === id) }
  function areaName(id: string) { return config.value.areas.find((area) => area.id === id)?.shortName ?? '地区待确认' }
  function artistWorks(id: string) { return publicWorks.value.filter((work) => work.artistId === id) }
  function filteredWorks(filters: WorkFilters) { return filterWorks(publicWorks.value, publicArtists.value, filters) }
  function isFavorite(id: string) { return favoriteIds.value.includes(id) }
  function favoriteCount(work: Work) { return Math.max(0, work.favoriteCount ?? 0) + (isFavorite(work.id) ? 1 : 0) }
  async function loadAccountFavorites() {
    if (!cloudFavorites() || !portal.registered.value) return
    const generation = portal.getSessionGeneration(), revision = favoriteRevision
    favoritesLoading.value = true; favoritesError.value = ''
    try { const ids = await getWebFavorites(); if (portal.isSessionCurrent(generation) && revision === favoriteRevision) favoriteIds.value = ids }
    catch (cause) { if (portal.isSessionCurrent(generation)) favoritesError.value = cause instanceof Error ? cause.message : '收藏暂未加载，请重试' }
    finally { if (portal.isSessionCurrent(generation)) favoritesLoading.value = false }
  }
  async function importLegacyFavorites() {
    if (!legacyFavoritesPending.value || importingFavorites.value) return
    const generation = portal.getSessionGeneration(), owner = portal.account.value?.id
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({ title: '导入这台设备的旧收藏？', content: `检测到 ${legacyFavoriteIds.value.length} 个旧收藏。仅当这些收藏属于你时继续；导入后保存到当前账户，其他账户不会自动接收。`, confirmText: '确认导入', cancelText: '暂不导入', success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || !portal.isSessionCurrent(generation)) return
    importingFavorites.value = true; favoritesError.value = ''
    try {
      await favoriteTail
      if (!portal.isSessionCurrent(generation)) return
      const ids = await importWebFavorites(legacyFavoriteIds.value)
      if (!portal.isSessionCurrent(generation)) return
      favoriteRevision++; favoriteIds.value = ids
      uni.setStorageSync(`makeup-tool-favorites-imported:${owner}`, true)
      legacyFavoriteIds.value = []
      uni.showToast({ title: '旧收藏已导入当前账户', icon: 'none' })
    } catch (cause) { if (portal.isSessionCurrent(generation)) favoritesError.value = cause instanceof Error ? cause.message : '导入失败，旧收藏仍保留在本机' }
    finally { if (portal.isSessionCurrent(generation)) importingFavorites.value = false }
  }
  async function toggleFavorite(id: string) {
    if (!requireRegisteredAction()) return
    if (!publicWorks.value.some((work) => work.id === id)) return
    if (cloudFavorites()) {
      if (importingFavorites.value) return
      if (pendingFavorites.has(id)) return
      const generation = portal.getSessionGeneration(), selected = !isFavorite(id), revision = ++favoriteRevision
      favoriteIds.value = toggleFavoriteIds(favoriteIds.value, id)
      pendingFavorites.add(id)
      const request = favoriteTail.then(async () => {
        if (!portal.isSessionCurrent(generation)) return
        try {
          const ids = await setWebFavorite(id, selected)
          if (!portal.isSessionCurrent(generation)) return
          if (revision === favoriteRevision) favoriteIds.value = ids
          uni.showToast({ title: selected ? '已收藏' : '已取消收藏', icon: 'none' })
        } catch (cause) {
          if (!portal.isSessionCurrent(generation)) return
          if (isFavorite(id) === selected) favoriteIds.value = toggleFavoriteIds(favoriteIds.value, id)
          uni.showToast({ title: cause instanceof Error ? cause.message : '收藏未保存，请重试', icon: 'none' })
        } finally { if (portal.isSessionCurrent(generation)) pendingFavorites.delete(id) }
      })
      favoriteTail = request.catch(() => {})
      await request
      return
    }
    favoriteIds.value = toggleFavoriteIds(favoriteIds.value, id)
    uni.setStorageSync(FAVORITES_KEY, favoriteIds.value)
    uni.showToast({ title: isFavorite(id) ? '已收藏' : '已取消收藏', icon: 'none' })
  }
  function setDiscoveryPreset(filters: Partial<WorkFilters>) { discoveryPreset.value = { ...filters } }
  function consumeDiscoveryPreset() { const value = { ...discoveryPreset.value }; discoveryPreset.value = {}; return value }

  function matchCandidates(demand: MakeupDemand) {
    return rankMakeupCandidates(normalizeMakeupDemand(demand, config.value), { config: config.value, artists: publicArtists.value, works: publicWorks.value }, matchFeedback.value, portal.account.value?.personalProfile?.gender)
  }
  function feedbackStorageKey() { return cloudFavorites() ? `${MATCH_FEEDBACK_KEY}:account:${portal.account.value?.id || 'guest'}` : MATCH_FEEDBACK_KEY }
  function loadAccountFeedback() { if (cloudFavorites()) matchFeedback.value = safeMatchFeedback(uni.getStorageSync(feedbackStorageKey())) }
  async function parseMatchDemand(text: string, useAi: boolean, consentReceiptId?: string) {
    if (!requireRegisteredAction({ returnTo: '/pages/match/index' })) throw new Error('必须先注册才能使用')
    if (!text.trim() || text.length > 500) throw new Error('请填写 1—500 字的需求')
    return parseAssistantDemand(text, config.value, useAi, consentReceiptId)
  }
  function recordMatchFeedback(sessionId: string, demand: MakeupDemand, artistId: string, kind: MatchFeedback['kind'], reason?: MatchFeedbackReason) {
    if (!requireRegisteredAction()) return
    if (!sessionId || !matchCandidates(demand.people > 1 ? { ...demand, people: 1 } : demand).some((candidate) => candidate.artistId === artistId)) return
    const signature = demandSignature(normalizeMakeupDemand(demand, config.value))
    const item: MatchFeedback = { id: newId('match-feedback'), sessionId, artistId, demandSignature: signature, kind, ...(kind === 'not_suitable' && reason ? { reason } : {}), createdAt: now() }
    matchFeedback.value = [...matchFeedback.value.filter((existing) => !(existing.sessionId === sessionId && existing.artistId === artistId && existing.demandSignature === signature && (kind === 'contact_intent' ? existing.kind === kind : existing.kind !== 'contact_intent'))), item].slice(-200)
    uni.setStorageSync(feedbackStorageKey(), matchFeedback.value)
  }
  function clearMatchFeedback() { if (!requireRegisteredAction()) return; matchFeedback.value = []; uni.removeStorageSync(feedbackStorageKey()) }

  async function signInAsPublisher() {
    if (runtimeConfig.isDemo) { currentPublisherId.value = 'artist-peach'; portal.establishDemoAccount('user-peach', 'artist'); persist(); return }
    let generation = portal.getSessionGeneration()
    try {
      const session = await loginPublisher(); if (!portal.isSessionCurrent(generation)) throw new Error('登录流程已取消，请重新选择入口'); portal.establishAccount(session.user); generation = portal.getSessionGeneration()
      if (!portal.identityVerified.value) return
      // A temporary queue error must not erase a verified management identity.
      // Management pages load their own data and display a retry state.
      if (session.user.role === UserRole.ADMIN) { void loadModerationQueues().catch(() => {}); return }
      const [profile, ownWorks] = await Promise.all([getPublisherProfile(), getPublisherWorks()])
      if (!portal.isSessionCurrent(generation)) return
      privateProfile.value = profile; privateWorks.value = ownWorks
      currentPublisherId.value = profile?.id ?? ''; signedIn.value = true
    } catch (error) { if (portal.isSessionCurrent(generation)) signOut(); throw error }
  }
  async function signInAsConsumer() { signOut(); await portal.signInAsConsumer() }
  async function signInForClient(intent: LoginIntent, options: { verifyPhone?: boolean } = {}) {
    if (intent !== 'consumer' && intent !== 'artist') throw new Error('请选择消费者端或化妆师端')
    if (portal.registered.value && sessionRole.value === UserRole.ADMIN) return
    signOut()
    const attempt = loginAttemptRevision
    portal.setPhoneVerificationPending(Boolean(options.verifyPhone))
    try {
      if (intent === 'artist') await signInAsPublisher()
      else await portal.signInAsConsumer()
    } catch (cause) { if (attempt === loginAttemptRevision) signOut(); throw cause }
  }
  function cancelLoginAttempt(): boolean {
    // Leaving a completed login or opening its privacy page must retain that valid session.
    if (portal.registered.value) return false
    signOut()
    return true
  }
  async function signInWebIdentity(method: 'email' | 'phone', identifier: string, code: string, intent: LoginIntent) {
    if (runtimeConfig.isDemo) throw new Error('请通过独立演示入口体验')
    if (intent !== 'consumer' && intent !== 'artist') throw new Error('请选择消费者端或化妆师端')
    signOut({ localOnly: true })
    const attempt = loginAttemptRevision
    await pendingWebLogout
    const generation = portal.getSessionGeneration()
    const login = method === 'email' ? loginWebEmail : loginWebPhone
    const session = await login(identifier, code, intent === 'artist' ? UserRole.PUBLISHER : UserRole.CONSUMER)
    if (attempt !== loginAttemptRevision || !portal.isSessionCurrent(generation)) throw new Error('登录流程已取消，请重新验证')
    portal.establishAccount(session.user)
    portal.setPhoneVerificationPending(false)
    loadAccountFeedback()
    void loadAccountFavorites()
    trackPageView(true)
    const establishedGeneration = portal.getSessionGeneration()
    if (session.user.role === UserRole.ADMIN) void loadModerationQueues().catch(() => {})
    else if (session.user.role === UserRole.PUBLISHER) {
      // The workspace can retry a failed private catalogue request without discarding login.
      try {
        const [profile, ownWorks] = await Promise.all([getPublisherProfile(), getPublisherWorks()])
        if (!portal.isSessionCurrent(establishedGeneration)) return
        privateProfile.value = profile; privateWorks.value = ownWorks; currentPublisherId.value = profile?.id ?? ''
      } catch { /* The signed-in workspace provides retry states for private data. */ }
    }
  }
  async function signInWebPhone(phone: string, code: string, intent: LoginIntent) { return signInWebIdentity('phone', phone, code, intent) }
  async function signInWebEmail(email: string, code: string, intent: LoginIntent) { return signInWebIdentity('email', email, code, intent) }
  async function restoreSession() {
    if (runtimeConfig.isDemo) return
    if (hasPendingPhoneVerification()) { signOut(); return }
    if (!hasSession()) return
    let generation = portal.getSessionGeneration()
    try {
      const user = await getAccount(); if (!portal.isSessionCurrent(generation)) return; portal.establishAccount(user); generation = portal.getSessionGeneration()
      if (runtimeConfig.isBrowser) trackPageView(true)
      loadAccountFeedback()
      void loadAccountFavorites()
      if (portal.identityVerified.value && user.role === UserRole.ADMIN) void loadModerationQueues().catch(() => {})
      else if (portal.identityVerified.value && user.role === UserRole.PUBLISHER) { const [profile, ownWorks] = await Promise.all([getPublisherProfile(), getPublisherWorks()]); if (!portal.isSessionCurrent(generation)) return; privateProfile.value = profile; privateWorks.value = ownWorks; currentPublisherId.value = profile?.id ?? '' }
    } catch { if (portal.isSessionCurrent(generation)) signOut() }
  }
  async function changeWebPhone(phone: string, code: string) {
    if (!runtimeConfig.isBrowser || runtimeConfig.isDemo || !portal.registered.value) throw new Error('请先登录正式网页账户')
    const generation = portal.getSessionGeneration()
    const previous = portal.account.value
    const user = await confirmWebPhoneChange(phone, code)
    if (!portal.isSessionCurrent(generation)) throw new Error('账户已切换，请重新查看绑定状态')
    if (user.id !== previous?.id) throw new Error('手机号绑定返回的账户不一致，请重新核对')
    portal.establishAccount(user)
    portal.setPhoneVerificationPending(false)
    if (previous.role !== user.role) { portal.bookings.value = []; portal.availability.value = []; portal.clients.value = []; portal.notifications.value = []; portal.managedAccounts.value = []; portal.campaigns.value = []; portal.reminderSettings.value = { enabled: false, templateId: '' } }
    if (user.role !== UserRole.ADMIN) { moderationArtists.value = []; moderationWorks.value = []; reports.value = [] }
    if (user.role === UserRole.CONSUMER) { privateProfile.value = null; privateWorks.value = []; currentPublisherId.value = '' }
    else if (user.role === UserRole.ADMIN) void loadModerationQueues().catch(() => {})
  }
  async function bindPhone(code: string, expectedPhone?: string) {
    const attempt = loginAttemptRevision
    try { await portal.bindPhone(code, expectedPhone) }
    catch (cause) { if (attempt === loginAttemptRevision && !portal.registered.value) signOut(); throw cause }
    const generation = portal.getSessionGeneration()
    if (sessionRole.value === UserRole.ADMIN) void loadModerationQueues().catch(() => {})
    else if (sessionRole.value === UserRole.PUBLISHER) { const [profile, ownWorks] = await Promise.all([getPublisherProfile(), getPublisherWorks()]); if (!portal.isSessionCurrent(generation)) return; privateProfile.value = profile; privateWorks.value = ownWorks; currentPublisherId.value = profile?.id ?? '' }
  }
  function signInAsAdminDemo() { if (!runtimeConfig.isDemo || !runtimeConfig.allowAdminDemo) throw new Error('管理演示入口未启用，请使用本人已验证的管理账号'); portal.establishDemoAccount('demo-admin', 'admin'); persist() }
  function signOut(options: { localOnly?: boolean } = {}) {
    loginAttemptRevision++
    clearSession(); signedIn.value = false; sessionRole.value = UserRole.CONSUMER; portal.clearPrivatePortal()
    privateProfile.value = null; privateWorks.value = []; moderationArtists.value = []; moderationWorks.value = []
    if (!runtimeConfig.isDemo) { reports.value = []; currentPublisherId.value = '' }
    clearImageSourceCache()
    if (cloudFavorites()) { favoriteRevision++; favoriteIds.value = []; matchFeedback.value = []; favoritesLoading.value = false; favoritesError.value = ''; importingFavorites.value = false; pendingFavorites.clear(); favoriteTail = Promise.resolve() }
    // Serialize SDK sign-out so a fast account switch cannot clear a newer login.
    if (!options.localOnly && !runtimeConfig.isDemo && runtimeConfig.isBrowser) pendingWebLogout = pendingWebLogout.then(() => logoutWeb()).catch(() => {})
    persist()
  }

  function mergeArtist(profile: ArtistProfile) {
    if (!runtimeConfig.isDemo) {
      invalidatePublicCatalog()
      privateProfile.value = profile
      if (!isPublicArtist(profile)) { artists.value = artists.value.filter((item) => item.id !== profile.id); works.value = works.value.filter((item) => item.artistId !== profile.id) }
      return
    }
    const index = artists.value.findIndex((item) => item.id === profile.id)
    if (index >= 0) artists.value[index] = profile
    else artists.value.unshift(profile)
  }
  function mergeWork(work: Work) {
    if (!runtimeConfig.isDemo) invalidatePublicCatalog()
    const target = runtimeConfig.isDemo ? works.value : privateWorks.value
    const index = target.findIndex((item) => item.id === work.id)
    if (index >= 0) target[index] = work
    else target.unshift(work)
    if (!runtimeConfig.isDemo && (work.status !== ReviewStatus.APPROVED || !work.rightsConfirmed)) works.value = works.value.filter((item) => item.id !== work.id)
  }
  function mergeWorks(items: Work[]) { items.forEach(mergeWork) }

  async function saveProfile(input: ArtistProfileInput) {
    const account = portal.assertAccount('artist')
    if (!isGender(account.personalProfile?.gender)) throw new Error('请先在个人资料中选择本人性别（男 / 女）')
    if (!isServiceGenderScope(input.serviceGenderScope)) throw new Error('请选择接约范围：仅接同性或愿意服务所有性别')
    const areaError = input.areaIds.length ? getServiceAreaError(input.areaIds, config.value) : undefined; if (areaError) throw new Error(areaError)
    if (!runtimeConfig.isDemo) {
      const generation = portal.getSessionGeneration(), saved = await savePublisherProfile(input)
      if (!portal.isSessionCurrent(generation)) throw new Error('账户已切换，请重新打开个人主页')
      currentPublisherId.value = saved.id; mergeArtist(saved); return saved
    }
    const profile = currentPublisher.value
    if (!profile) throw new Error('发布者资料不存在')
    Object.assign(profile, clone(input), { gender: account.personalProfile.gender, status: ReviewStatus.DRAFT, rejectReason: undefined, updatedAt: now() })
    persist()
    return profile
  }
  async function submitProfile() {
    const account = portal.assertAccount('artist')
    if (!isGender(account.personalProfile?.gender)) throw new Error('请先在个人资料中选择本人性别（男 / 女）')
    if (!runtimeConfig.isDemo) { const generation = portal.getSessionGeneration(), saved = await submitPublisherProfile(); if (!portal.isSessionCurrent(generation)) throw new Error('账户已切换，请重新打开个人主页'); currentPublisherId.value = saved.id; mergeArtist(saved); return saved }
    const profile = currentPublisher.value
    if (!profile) throw new Error('发布者资料不存在')
    const areaError = getServiceAreaError(profile.areaIds, config.value); if (areaError) throw new Error(areaError)
    const errors = validateArtistProfile(profile)
    if (errors.length) throw new Error(errors[0])
    profile.status = ReviewStatus.PENDING; profile.moderationFlags = portal.contentRiskFlags([profile.displayName, profile.bio, profile.serviceNotes, ...profile.services.map((service) => `${service.name} ${service.description}`)].join(' ')); profile.rejectReason = undefined; profile.updatedAt = now(); persist(); return profile
  }
  async function saveWork(input: WorkInput) {
    portal.assertAccount('artist')
    if (!runtimeConfig.isDemo) { const generation = portal.getSessionGeneration(), saved = await savePublisherWork(input); if (!portal.isSessionCurrent(generation)) throw new Error('账户已切换，请重新打开作品管理'); mergeWork(saved); return saved }
    const existing = input.id ? works.value.find((work) => work.id === input.id && work.artistId === currentPublisherId.value) : undefined
    if (existing) Object.assign(existing, clone(input), { status: ReviewStatus.DRAFT, rejectReason: undefined, updatedAt: now() })
    else works.value.unshift({ ...clone(input), id: newId('work'), artistId: currentPublisherId.value, favoriteCount: 0, status: ReviewStatus.DRAFT, isDemo: runtimeConfig.isDemo, createdAt: now(), updatedAt: now() })
    persist(); return existing ?? works.value[0]!
  }
  async function submitWork(id: string) {
    portal.assertAccount('artist')
    if (!runtimeConfig.isDemo) { const generation = portal.getSessionGeneration(), saved = await submitPublisherWork(id); if (!portal.isSessionCurrent(generation)) throw new Error('账户已切换，请重新打开作品管理'); mergeWork(saved); return saved }
    const item = works.value.find((work) => work.id === id && work.artistId === currentPublisherId.value); if (!item) throw new Error('作品不存在'); const errors = validateWork(item); if (errors.length) throw new Error(errors[0]); item.status = ReviewStatus.PENDING; item.moderationFlags = portal.contentRiskFlags(`${item.title} ${item.description} ${item.tags.join(' ')}`); item.rejectReason = undefined; item.updatedAt = now(); persist(); return item
  }
  async function deleteWork(id: string) {
    portal.assertAccount('artist')
    if (!runtimeConfig.isDemo) { const generation = portal.getSessionGeneration(); await deletePublisherWork(id); if (!portal.isSessionCurrent(generation)) return; privateWorks.value = privateWorks.value.filter((work) => work.id !== id); await loadPublicCatalog({ force: true }); return }
    works.value = works.value.filter((work) => !(work.id === id && work.artistId === currentPublisherId.value)); persist()
  }

  async function report(targetType: FeedbackTargetType, targetId: string | undefined, reason: FeedbackReason, description: string) {
    portal.assertAccount()
    if (!runtimeConfig.isDemo) return createFeedback({ targetType, targetId, reason, description })
    const item: FeedbackReport = { id: newId('report'), targetType, targetId, reason, description, status: FeedbackStatus.PENDING, createdAt: now(), updatedAt: now() }
    reports.value.unshift(item); persist(); return item
  }

  async function loadModerationQueues() {
    if (runtimeConfig.isDemo || sessionRole.value !== UserRole.ADMIN) return
    const generation = portal.getSessionGeneration(), revision = ++moderationLoadRevision
    const [profilesQueue, worksQueue, reportsQueue, publishersQueue] = await Promise.all([getModerationQueue('profiles'), getModerationQueue('works'), getModerationQueue('reports'), getModerationQueue('publishers')])
    if (!portal.isSessionCurrent(generation) || revision !== moderationLoadRevision) return
    const profilesById = new Map(publishersQueue.map((profile) => [profile.id, profile])); profilesQueue.forEach((profile) => profilesById.set(profile.id, profile)); moderationArtists.value = [...profilesById.values()]; moderationWorks.value = worksQueue; reports.value = reportsQueue
  }
  async function reviewProfile(id: string, status: ReviewStatus.APPROVED | ReviewStatus.REJECTED, reason: string) { portal.assertAccount('admin'); if (!runtimeConfig.isDemo) { await moderate('profiles', id, { status, reason }); await Promise.all([loadModerationQueues(), loadPublicCatalog({ force: true })]); return }; const item = artists.value.find((artist) => artist.id === id); if (!item) return; item.status = status; item.rejectReason = status === ReviewStatus.REJECTED ? reason : undefined; item.updatedAt = now(); persist() }
  async function reviewWork(id: string, status: ReviewStatus.APPROVED | ReviewStatus.REJECTED | ReviewStatus.HIDDEN | ReviewStatus.DISABLED, reason: string) { portal.assertAccount('admin'); if (!runtimeConfig.isDemo) { await moderate('works', id, { status, reason }); await Promise.all([loadModerationQueues(), loadPublicCatalog({ force: true })]); return }; const item = works.value.find((work) => work.id === id); if (!item) return; item.status = status; item.rejectReason = status === ReviewStatus.APPROVED ? undefined : reason; item.updatedAt = now(); persist() }
  async function removeModeratedWork(id: string, reason: string) { if (reason.trim().length < 2 || reason.length > 200) throw new Error('请填写2至200字的处理依据'); return reviewWork(id, ReviewStatus.DISABLED, reason) }
  async function disablePublisher(id: string, reason: string) { portal.assertAccount('admin'); if (!runtimeConfig.isDemo) { await moderate('publishers', id, { reason }); await Promise.all([loadModerationQueues(), loadPublicCatalog({ force: true })]); return }; const item = artists.value.find((artist) => artist.id === id); if (!item) return; await portal.updateAccount(item.userId, AccountStatus.DISABLED, reason); persist() }
  async function handleReport(id: string, status: FeedbackStatus.RESOLVED | FeedbackStatus.IGNORED, reason: string) { portal.assertAccount('admin'); if (!runtimeConfig.isDemo) { await moderate('reports', id, { status, reason }); await Promise.all([loadModerationQueues(), loadPublicCatalog({ force: true })]); return }; const item = reports.value.find((report) => report.id === id); if (!item) return; item.status = status; item.handledReason = reason; item.updatedAt = now(); persist() }

  return { ...portal, catalogLoaded, catalogRefreshing, catalogRefreshError, favoritesLoading, favoritesError, legacyFavoritesPending, importingFavorites, loadAccountFavorites, importLegacyFavorites, signInWebPhone, signInWebEmail, changeWebPhone, signInForClient, cancelLoginAttempt, signInAsConsumer, restoreSession, bindPhone, removeModeratedWork, matchFeedback, matchFeedbackSummary, matchCandidates, parseMatchDemand, recordMatchFeedback, clearMatchFeedback, config, artists, works, reports, activeAreaId, activeArea, publicArtists, publicWorks, favoriteIds, favoriteWorks, currentPublisher, publisherWorks, pendingProfiles, pendingWorks, pendingReports, managedPublishers, signedIn, sessionRole, loading, loadError, hydrate, loadPublicCatalog, loadModerationQueues, resetDemo, setActiveArea, getPublicArtist, getPublicWork, areaName, artistWorks, filteredWorks, isFavorite, favoriteCount, toggleFavorite, setDiscoveryPreset, consumeDiscoveryPreset, signInAsPublisher, signInAsAdminDemo, signOut, saveProfile, submitProfile, submitWork, saveWork, deleteWork, report, reviewProfile, reviewWork, disablePublisher, handleReport }
})

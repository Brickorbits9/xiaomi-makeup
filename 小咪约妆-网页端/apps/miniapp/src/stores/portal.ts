import { computed, ref, type Ref } from 'vue'
import type { PublicAvailabilitySnapshot } from '@makeup-tool/contracts'
import { isEffectiveBookingBlock, isEnabledCampusArea, normalizePublicAvailabilityQuery, publicBusyIntervals } from '@makeup-tool/validation'
import { AccountStatus, BookingStatus, CampaignStatus, ReviewStatus, UserRole, type AppConfig, type ArtistProfile, type AvailabilityBlock, type AvailabilityInput, type Booking, type BookingInput, type Campaign, type CampaignInput, type ClientRecord, type ClientRecordInput, type ManagedAccount, type PersonalProfileInput, type PlatformNotification, type PortalRole, type ReminderSettings, type SessionUser, type Work } from '@makeup-tool/contracts'
import { createBookingFeeSnapshot, assertBookingDemandContext, assertBookingTransition, bookingCalendarDate, bookingOverlaps, contentRiskFlags, isBlockingBooking, normalizeAvailabilityInput, normalizeBookingInput, normalizeCampaignInput, normalizeClientRecordInput, validatePersonalProfileText, isGender, getGenderBookingError, getServiceAreaError } from '@makeup-tool/validation'
import * as api from '@/services/api'
import { hasVerifiedAccount } from '@/utils/accountVerification'

const KEY = 'makeup-tool-portals-v2'
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const id = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
const now = () => new Date().toISOString()

interface Context { signedIn: Ref<boolean>; sessionRole: Ref<UserRole>; currentPublisherId: Ref<string>; artists: Ref<ArtistProfile[]>; works: Ref<Work[]>; config: Ref<AppConfig>; onPersist?: () => void; refreshPublicCatalog?: () => Promise<void> }
interface DemoData { accounts: ManagedAccount[]; bookings: Booking[]; blocks: AvailabilityBlock[]; clients: ClientRecord[]; notifications: PlatformNotification[]; campaigns: Campaign[]; account: SessionUser | null; portalRole: PortalRole }

export function createPortalState(context: Context) {
  const account = ref<SessionUser | null>(null)
  api.configureLegalAccount(() => account.value)
  const portalRole = ref<PortalRole>('consumer')
  const bookings = ref<Booking[]>([])
  const availability = ref<AvailabilityBlock[]>([])
  const clients = ref<ClientRecord[]>([])
  const notifications = ref<PlatformNotification[]>([])
  const campaigns = ref<Campaign[]>([])
  const managedAccounts = ref<ManagedAccount[]>([])
  const reminderSettings = ref<ReminderSettings>({ enabled: false, templateId: '' })
  const phoneVerificationPending = ref(false)
  const identityVerified = computed(() => hasVerifiedAccount(account.value, api.runtimeConfig.isBrowser))
  const registered = computed(() => Boolean(!phoneVerificationPending.value && context.signedIn.value && account.value?.status === AccountStatus.ACTIVE && identityVerified.value))
  let sessionGeneration = 0
  let campaignLoadGeneration = 0
  let bookingLoadGeneration = 0
  let availabilityLoadGeneration = 0
  let clientLoadGeneration = 0
  let notificationLoadGeneration = 0
  let operationLoadGeneration = 0
  let personalProfileSaveGeneration = 0
  let data: DemoData = { accounts: [], bookings: [], blocks: [], clients: [], notifications: [], campaigns: [], account: null, portalRole: 'consumer' }

  function persistPortal() { if (api.runtimeConfig.isDemo) { data.account = account.value; data.portalRole = portalRole.value; uni.setStorageSync(KEY, clone(data)); context.onPersist?.() } }
  function ensureDemoAccounts() {
    for (const artist of context.artists.value) if (!data.accounts.some((item) => item.id === artist.userId)) data.accounts.push({ id: artist.userId, role: UserRole.PUBLISHER, status: artist.disabled ? AccountStatus.DISABLED : AccountStatus.ACTIVE, createdAt: artist.createdAt, ...(isGender(artist.gender) ? { personalProfile: { gender: artist.gender, nickname: artist.displayName, avatar: '', bio: '虚构演示身份', updatedAt: artist.updatedAt } } : {}), phoneBound: true, phoneMasked: '138****0000', profileId: artist.id, displayName: artist.displayName, workCount: context.works.value.filter((item) => item.artistId === artist.id).length, riskLabels: [] })
    for (const [userId, role] of [['demo-consumer', UserRole.CONSUMER], ['demo-admin', UserRole.ADMIN]] as const) if (!data.accounts.some((item) => item.id === userId)) data.accounts.push({ id: userId, role, status: AccountStatus.ACTIVE, createdAt: now(), phoneBound: false, workCount: 0, riskLabels: [] })
  }
  function hydratePortal() {
    if (!api.runtimeConfig.isDemo) return
    const saved = uni.getStorageSync(KEY) as Partial<DemoData> | ''
    if (saved && Array.isArray(saved.accounts) && Array.isArray(saved.bookings) && Array.isArray(saved.blocks) && Array.isArray(saved.clients) && Array.isArray(saved.notifications) && Array.isArray(saved.campaigns)) {
      data = clone(saved as DemoData)
      if (context.signedIn.value && data.account?.status === AccountStatus.ACTIVE && (data.account.role !== UserRole.ADMIN || api.runtimeConfig.allowAdminDemo)) {
        account.value = data.account
        context.sessionRole.value = data.account.role
        portalRole.value = data.account.role === UserRole.ADMIN ? 'admin' : data.account.role === UserRole.PUBLISHER ? 'artist' : 'consumer'
      }
    }
    ensureDemoAccounts()
    // Old demo sessions did not verify a phone. Require a new explicit login/binding.
    if (context.signedIn.value && !account.value) { context.signedIn.value = false; context.sessionRole.value = UserRole.CONSUMER }
  }
  function getSessionGeneration() { return sessionGeneration }
  function isSessionCurrent(generation: number) { return generation === sessionGeneration }
  function requireCurrentSession(generation: number) { if (!isSessionCurrent(generation)) throw new Error('账户已切换，请重新打开当前工作区') }
  function establishAccount(user: SessionUser, role?: PortalRole) {
    const currentProfile = account.value?.id === user.id ? account.value.personalProfile : undefined
    const incomingTime = Date.parse(user.personalProfile?.updatedAt ?? '')
    const keepCurrentProfile = currentProfile && (!Number.isFinite(incomingTime) || Date.parse(currentProfile.updatedAt) > incomingTime)
    if (account.value?.id !== user.id || account.value?.role !== user.role || account.value?.phoneBound !== user.phoneBound || account.value?.emailBound !== user.emailBound) sessionGeneration++
    account.value = clone({ ...user, ...(keepCurrentProfile ? { personalProfile: currentProfile } : {}), wechatBound: user.wechatBound ?? !api.runtimeConfig.isBrowser })
    context.signedIn.value = true; context.sessionRole.value = user.role
    portalRole.value = user.role === UserRole.ADMIN ? 'admin' : role === 'admin' ? (user.role === UserRole.PUBLISHER ? 'artist' : 'consumer') : role ?? (user.role === UserRole.PUBLISHER ? 'artist' : 'consumer')
    persistPortal()
  }
  function establishDemoAccount(userId: string, role: PortalRole) { ensureDemoAccounts(); const user = data.accounts.find((item) => item.id === userId); if (!user || user.status !== AccountStatus.ACTIVE) throw new Error('演示账号已被停用'); if (user.role === UserRole.ADMIN && !api.runtimeConfig.allowAdminDemo) throw new Error('管理演示入口未启用，请使用本人已验证的管理账号'); user.lastLoginAt = now(); establishAccount(user, role) }
  function setPhoneVerificationPending(value: boolean) { phoneVerificationPending.value = value; api.setPendingPhoneVerification(value) }
  function clearPrivatePortal() { sessionGeneration++; campaignLoadGeneration++; phoneVerificationPending.value = false; account.value = null; portalRole.value = 'consumer'; bookings.value = []; availability.value = []; clients.value = []; notifications.value = []; managedAccounts.value = []; campaigns.value = []; reminderSettings.value = { enabled: false, templateId: '' }; persistPortal() }
  function resetPortal() { data = { accounts: [], bookings: [], blocks: [], clients: [], notifications: [], campaigns: [], account: null, portalRole: 'consumer' }; clearPrivatePortal(); ensureDemoAccounts(); persistPortal() }
  function setPortalRole(role: PortalRole) {
    // Returning to a public tab must never turn a verified manager into a client.
    if (context.signedIn.value && account.value?.role === UserRole.ADMIN) { portalRole.value = 'admin'; persistPortal(); return }
    if (role === 'admin' && (!context.signedIn.value || account.value?.role !== UserRole.ADMIN)) throw new Error('当前账号没有管理团队权限')
    if (role === 'artist' && (!context.signedIn.value || ![UserRole.PUBLISHER, UserRole.ADMIN].includes(account.value?.role as UserRole))) throw new Error('请先登录化妆师账号')
    portalRole.value = role; persistPortal()
  }
  function assertAccount(role?: 'artist' | 'admin') {
    if (!context.signedIn.value || !account.value) throw new Error('请先登录本人账户')
    if (phoneVerificationPending.value) throw new Error('请先完成本次手机号验证')
    if (account.value.status !== AccountStatus.ACTIVE || (api.runtimeConfig.isDemo && data.accounts.find((item) => item.id === account.value?.id)?.status === AccountStatus.DISABLED)) throw new Error('账号已被停用')
    if (!identityVerified.value) throw new Error(api.runtimeConfig.isBrowser ? '请先完成本人邮箱或手机号验证' : '请先完成本人手机号验证')
    if (role === 'artist' && ![UserRole.PUBLISHER, UserRole.ADMIN].includes(account.value.role)) throw new Error('仅化妆师可以执行此操作')
    if (role === 'admin' && account.value.role !== UserRole.ADMIN) throw new Error('当前账号没有管理团队权限')
    return account.value
  }
  async function signInAsConsumer() { if (api.runtimeConfig.isDemo) establishDemoAccount('demo-consumer', 'consumer'); else { const generation = getSessionGeneration(); const response = await api.loginConsumer(); if (!isSessionCurrent(generation)) throw new Error('登录流程已取消，请重新选择入口'); establishAccount(response.user, 'consumer') } }
  async function bindPhone(code: string, expectedPhone?: string) { if (api.runtimeConfig.isDemo) throw new Error('演示模式请使用演示绑定入口'); if (!context.signedIn.value) throw new Error('请先微信登录'); const generation = getSessionGeneration(); const user = await api.bindAccountPhone(code, expectedPhone); if (!isSessionCurrent(generation)) throw new Error('账户已切换，请重新进行绑定'); establishAccount(user, portalRole.value); setPhoneVerificationPending(false) }
  function bindPhoneDemo(phone: string) {
    if (!api.runtimeConfig.isDemo || !context.signedIn.value || !account.value) throw new Error('当前模式不可使用演示绑定')
    if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('演示号码格式不正确')
    account.value.phoneBound = true; account.value.phoneMasked = `${phone.slice(0, 3)}****${phone.slice(-4)}`
    const user = data.accounts.find((item) => item.id === account.value!.id); if (user) Object.assign(user, account.value)
    setPhoneVerificationPending(false)
    persistPortal()
  }

  function bindEmailDemo(email: string) {
    if (!api.runtimeConfig.isDemo || !api.runtimeConfig.isBrowser || !context.signedIn.value || !account.value) throw new Error('当前模式不可使用邮箱演示')
    if (!/^[a-z0-9._+-]+@example\.invalid$/i.test(email)) throw new Error('请使用明确的虚拟演示邮箱')
    const user = { ...account.value, emailBound: true, emailMasked: `${email.split('@')[0]!.slice(0, 2)}***@example.invalid`, phoneBound: false, phoneMasked: undefined }
    const saved = data.accounts.find(item => item.id === user.id); if (saved) Object.assign(saved, user)
    establishAccount(user, portalRole.value); setPhoneVerificationPending(false); persistPortal()
  }

  async function savePersonalProfile(value: PersonalProfileInput): Promise<SessionUser> {
    const user = assertAccount()
    const errors = validatePersonalProfileText(value)
    if (errors.length) throw new Error(errors[0])
    if (typeof value.avatar !== 'string') throw new Error('请选择有效头像')
    const input: PersonalProfileInput = { nickname: value.nickname.trim(), bio: value.bio.trim(), avatar: value.avatar.trim(), gender: value.gender! }
    const generation = getSessionGeneration(), saveGeneration = ++personalProfileSaveGeneration
    if (api.runtimeConfig.isDemo) {
      const builtIn = /^\/static\/avatars\/(cloud|sage|peach|sun)\.svg$/
      const localImage = /^(wxfile:\/\/|file:\/\/|_doc\/|https?:\/\/(usr|localhost|127\.0\.0\.1)(\/|:))/
      const encodedImage = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/
      if (input.avatar && !(builtIn.test(input.avatar) || localImage.test(input.avatar) || encodedImage.test(input.avatar))) throw new Error('请选择内置头像或上传自己的图片')
      if (input.avatar.length > 300_000) throw new Error('头像文件较大，请压缩后重试')
      const saved = { ...clone(user), personalProfile: { ...input, updatedAt: now() } }
      const nextData = clone(data)
      const stored = nextData.accounts.find((item) => item.id === user.id)
      if (!stored) throw new Error('账户状态已变化，请重新登录')
      Object.assign(stored, saved)
      nextData.account = clone(saved); nextData.portalRole = portalRole.value
      try { uni.setStorageSync(KEY, nextData) } catch { throw new Error('本机资料保存失败，请换用内置头像或检查可用存储后重试') }
      data = nextData; account.value = clone(saved)
      for (const artist of context.artists.value.filter(item => item.userId === user.id)) artist.gender = input.gender!
      context.onPersist?.()
      return clone(saved)
    }
    const saved = await api.saveAccountPersonalProfile(input)
    requireCurrentSession(generation)
    if (saveGeneration !== personalProfileSaveGeneration || saved.id !== user.id) throw new Error('资料保存状态已变化，请重新查看当前账户')
    establishAccount(saved, portalRole.value)
    await context.refreshPublicCatalog?.().catch(() => {})
    return saved
  }

  function pushNotification(userId: string, kind: PlatformNotification['kind'], title: string, body: string, target: { bookingId?: string; campaignId?: string }) { data.notifications.unshift({ id: id('notice'), userId, kind, title, body, ...target, createdAt: now() }); data.notifications = data.notifications.slice(0, 1000) }
  function expireRequests() {
    if (!api.runtimeConfig.isDemo) return
    for (const booking of data.bookings.filter((item) => item.status === BookingStatus.REQUESTED && Date.parse(item.expiresAt ?? new Date(Math.min(Date.parse(item.createdAt) + 86400_000, Date.parse(item.startAt))).toISOString()) <= Date.now())) { booking.status = BookingStatus.DECLINED; booking.statusReason = '超时未确认，预约申请已关闭'; booking.updatedAt = now(); for (const userId of [booking.consumerId, booking.publisherUserId]) pushNotification(userId, 'BOOKING_STATUS', '预约申请已超时关闭', '请先微信联系，再重新选择时间提交。', { bookingId: booking.id }) }
    persistPortal()
  }
  function ownedArtist() { const user = assertAccount('artist'); const artist = context.artists.value.find((item) => item.id === context.currentPublisherId.value && item.userId === user.id && !item.disabled); if (!artist) throw new Error('请先完善化妆师资料'); return artist }
  async function loadBookings(scope: 'consumer' | 'artist' = portalRole.value === 'artist' ? 'artist' : 'consumer') {
    expireRequests()
    const user = assertAccount(scope === 'artist' ? 'artist' : undefined)
    const generation = getSessionGeneration(), loadGeneration = ++bookingLoadGeneration
    const items = api.runtimeConfig.isDemo ? clone(data.bookings.filter((item) => scope === 'artist' ? item.publisherUserId === user.id : item.consumerId === user.id)) : await api.listBookings(scope)
    if (!isSessionCurrent(generation) || loadGeneration !== bookingLoadGeneration) return
    bookings.value = items
    bookings.value.sort((a, b) => b.startAt.localeCompare(a.startAt))
  }
  async function createBooking(value: BookingInput) {
    expireRequests()
    const user = assertAccount(), input = normalizeBookingInput(value)
    if (api.runtimeConfig.isDemo) api.assertActiveLegalConsent(input.consentReceiptId, 'BOOKING_SERVICE')
    if (!isGender(user.personalProfile?.gender)) throw new Error('预约前请先在个人资料中选择本人性别（男 / 女）')
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.sendBooking(input); requireCurrentSession(generation); await loadBookings('consumer'); return result }
    ensureDemoAccounts()
    const artist = context.artists.value.find((item) => item.id === input.artistId && item.status === ReviewStatus.APPROVED && !item.disabled)
    if (!artist || data.accounts.find((item) => item.id === artist.userId)?.status !== AccountStatus.ACTIVE) throw new Error('该化妆师当前不可预约')
    if (artist.userId === user.id) throw new Error('不能预约自己')
    const owner = data.accounts.find(item => item.id === artist.userId)
    const policyError = getGenderBookingError(user.personalProfile?.gender, owner?.personalProfile?.gender, artist.serviceGenderScope)
    if (policyError) throw new Error(policyError)
    const areaError = getServiceAreaError(artist.areaIds, context.config.value, false); if (areaError) throw new Error(areaError)
    assertBookingDemandContext(input.demandSnapshot, artist.areaIds, context.config.value)
    const service = artist.services.find((item) => item.id === input.serviceId)
    if (!service) throw new Error('服务项目已变化，请重新选择')
    if (service.maxPeople !== undefined && input.people > service.maxPeople) throw new Error('预约人数超过该服务人数上限')
    if (service.durationMinutes && Date.parse(input.endAt) - Date.parse(input.startAt) < service.durationMinutes * 60_000) throw new Error('预约时长短于该服务参考时长')
    if (data.bookings.some((item) => item.artistId === artist.id && isBlockingBooking(item.status) && bookingOverlaps(item, input)) || data.blocks.some((item) => item.artistId === artist.id && bookingOverlaps(item, input))) throw new Error('该时间已被占用，请选择其他时间')
    const result: Booking = { ...input, ...createBookingFeeSnapshot(service, input.people), id: id('booking'), consumerId: user.id, publisherUserId: artist.userId, artistName: artist.displayName, serviceName: service.name, referencePrice: service.referencePrice, priceUnit: service.priceUnit, contactPhone: user.phoneBound ? '13800000000' : '', ...(user.emailBound ? { contactEmail: `${user.id}@example.invalid` } : {}), status: BookingStatus.REQUESTED, expiresAt: new Date(Math.min(Date.now() + 86400_000, Date.parse(input.startAt))).toISOString(), createdAt: now(), updatedAt: now() }
    api.bindDemoLegalConsentBooking(input.consentReceiptId, result.id)
    data.bookings.push(result); pushNotification(artist.userId, 'BOOKING_NEW', '收到新的预约申请', `${input.consumerName}申请预约${service.name}，请核对时间并处理。`, { bookingId: result.id }); persistPortal(); await loadBookings('consumer'); return clone(result)
  }
  async function updateBooking(bookingId: string, status: BookingStatus, reason = '', consentReceiptId?: string) {
    expireRequests()
    const user = assertAccount()
    if (status === BookingStatus.CONFIRMED && !isGender(user.personalProfile?.gender)) throw new Error('接约前请先在个人资料中选择本人性别（男 / 女）')
    if (status === BookingStatus.CONFIRMED && api.runtimeConfig.isDemo) api.assertActiveLegalConsent(consentReceiptId, 'BOOKING_SERVICE')
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.changeBooking(bookingId, status, reason, consentReceiptId); requireCurrentSession(generation); await loadBookings(); return result }
    const item = data.bookings.find((booking) => booking.id === bookingId)
    if (!item || ![item.consumerId, item.publisherUserId].includes(user.id)) throw new Error('预约不存在或无权处理')
    const actor = item.publisherUserId === user.id && portalRole.value === 'artist' ? 'artist' : 'consumer'
    if (actor === 'artist') assertAccount('artist')
    assertBookingTransition(item, status, actor)
    if (status === BookingStatus.CONFIRMED) {
      const artist = context.artists.value.find(profile => profile.id === item.artistId && profile.userId === item.publisherUserId && profile.status === ReviewStatus.APPROVED && !profile.disabled)
      const consumer = data.accounts.find(account => account.id === item.consumerId)
      if (!artist || !consumer || consumer.status !== AccountStatus.ACTIVE) throw new Error('关联账号或化妆师主页状态已变化，请重新核对')
      const policyError = getGenderBookingError(consumer.personalProfile?.gender, user.personalProfile?.gender, artist.serviceGenderScope)
      if (policyError) throw new Error(policyError)
      const areaError = getServiceAreaError(artist.areaIds, context.config.value, false); if (areaError) throw new Error(areaError)
      assertBookingDemandContext(item.demandSnapshot, artist.areaIds, context.config.value)
    }
    if (reason.length > 200) throw new Error('处理说明不可超过200字')
    if ([BookingStatus.DECLINED, BookingStatus.CANCELLED].includes(status) && reason.trim().length < 2) throw new Error('请填写取消或拒绝的原因')
    if (status === BookingStatus.CONFIRMED)
    {
      api.bindDemoLegalConsentBooking(consentReceiptId, item.id)
      item.providerConsentReceiptId = consentReceiptId
    }
    Object.assign(item, { status, statusReason: reason.trim(), updatedAt: now() })
    const labels = { CONFIRMED: '已确认', DECLINED: '未接受', CANCELLED: '已取消', COMPLETED: '已完成', REQUESTED: '待确认' }
    pushNotification(actor === 'artist' ? item.consumerId : item.publisherUserId, 'BOOKING_STATUS', `预约${labels[status]}`, `${item.artistName} · ${item.serviceName}。请在预约列表查看详情。`, { bookingId }); persistPortal(); await loadBookings(); return clone(item)
  }
  async function getPublicAvailabilitySnapshot(artistIds: string[], date: string): Promise<PublicAvailabilitySnapshot>
  {
    const query = normalizePublicAvailabilityQuery({ artistIds, date })
    if (!api.runtimeConfig.isDemo) return api.getPublicAvailability(query.artistIds, query.date)
    ensureDemoAccounts()
    const artists = query.artistIds.map(artistId =>
    {
      const artist = context.artists.value.find(item => item.id === artistId && item.status === ReviewStatus.APPROVED && !item.disabled && item.areaIds.some(isEnabledCampusArea))
      const checked = Boolean(artist && data.accounts.some(item => item.id === artist.userId && item.status === AccountStatus.ACTIVE))
      const busy = checked ? publicBusyIntervals([...data.blocks.filter(item => item.artistId === artistId), ...data.bookings.filter(item => item.artistId === artistId && isEffectiveBookingBlock(item))], query.date) : []
      return { artistId, checked, busy }
    })
    return { date: query.date, checkedAt: now(), artists }
  }
  async function loadAvailability(artistId?: string) {
    expireRequests()
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), loadGeneration = ++availabilityLoadGeneration; const items = await api.listAvailability(artistId); if (isSessionCurrent(generation) && loadGeneration === availabilityLoadGeneration) availability.value = items; return }
    const artist = artistId ? context.artists.value.find((item) => item.id === artistId && item.status === ReviewStatus.APPROVED && !item.disabled) : ownedArtist()
    if (!artist) throw new Error('化妆师当前不可预约')
    const own = !artistId && account.value?.id === artist.userId
    const blocks = data.blocks.filter((item) => item.artistId === artist.id).map((item) => own ? item : { ...item, publisherUserId: '', note: '暂不接约' })
    const occupied = data.bookings.filter((item) => item.artistId === artist.id && isBlockingBooking(item.status)).map((item) => ({ id: `occupied-${item.id}`, artistId: artist.id, publisherUserId: '', startAt: item.startAt, endAt: item.endAt, note: '已预约', createdAt: item.createdAt }))
    availability.value = clone(own ? blocks : [...blocks, ...occupied])
  }
  async function saveAvailability(value: AvailabilityInput) {
    assertAccount('artist'); const input = normalizeAvailabilityInput(value)
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.sendAvailability(input); requireCurrentSession(generation); await loadAvailability(); return result }
    const artist = ownedArtist()
    if (data.bookings.some((item) => item.artistId === artist.id && isBlockingBooking(item.status) && bookingOverlaps(item, input)) || data.blocks.some((item) => item.artistId === artist.id && bookingOverlaps(item, input))) throw new Error('该时段已有预约或休息安排')
    const item = { ...input, id: id('block'), artistId: artist.id, publisherUserId: artist.userId, createdAt: now() }; data.blocks.push(item); persistPortal(); await loadAvailability(); return clone(item)
  }
  async function deleteAvailability(blockId: string) { const user = assertAccount('artist'); if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(); await api.removeAvailability(blockId); requireCurrentSession(generation) } else { if (!data.blocks.some((item) => item.id === blockId && item.publisherUserId === user.id)) throw new Error('日程不存在或无权删除'); data.blocks = data.blocks.filter((item) => item.id !== blockId); persistPortal() }; await loadAvailability() }
  async function loadClients() { const user = assertAccount('artist'), generation = getSessionGeneration(), loadGeneration = ++clientLoadGeneration; const items = api.runtimeConfig.isDemo ? clone(data.clients.filter((item) => item.publisherUserId === user.id)) : await api.listClients(); if (isSessionCurrent(generation) && loadGeneration === clientLoadGeneration) clients.value = items }
  async function saveClient(value: ClientRecordInput) {
    const user = assertAccount('artist'), input = normalizeClientRecordInput(value)
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.sendClient(input); requireCurrentSession(generation); await loadClients(); return result }
    if (input.sourceBookingId && !data.bookings.some((item) => item.id === input.sourceBookingId && item.publisherUserId === user.id && item.archiveConsent && [BookingStatus.CONFIRMED, BookingStatus.COMPLETED].includes(item.status))) throw new Error('该预约尚未确认、未授权建立档案或不属于当前化妆师')
    const previous = input.id ? data.clients.find((item) => item.id === input.id && item.publisherUserId === user.id) : input.sourceBookingId ? data.clients.find((item) => item.sourceBookingId === input.sourceBookingId && item.publisherUserId === user.id) : undefined
    if (input.id && !previous) throw new Error('客户档案不存在或无权编辑')
    const record: ClientRecord = { ...input, id: previous?.id ?? id('client'), publisherUserId: user.id, createdAt: previous?.createdAt ?? now(), updatedAt: now() }
    if (previous) Object.assign(previous, record); else data.clients.push(record)
    persistPortal(); await loadClients(); return clone(record)
  }
  async function deleteClient(clientId: string) { const user = assertAccount('artist'); if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(); await api.removeClient(clientId); requireCurrentSession(generation) } else { if (!data.clients.some((item) => item.id === clientId && item.publisherUserId === user.id)) throw new Error('客户档案不存在或无权删除'); data.clients = data.clients.filter((item) => item.id !== clientId); persistPortal() }; await loadClients() }
  async function loadNotifications() {
    expireRequests()
    const user = assertAccount()
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), loadGeneration = ++notificationLoadGeneration; const items = await api.listNotifications(); if (isSessionCurrent(generation) && loadGeneration === notificationLoadGeneration) notifications.value = items; return }
    for (const item of data.bookings.filter((booking) => [booking.consumerId, booking.publisherUserId].includes(user.id) && booking.status === BookingStatus.CONFIRMED && Date.parse(booking.startAt) > Date.now() && Date.parse(booking.startAt) <= Date.now() + 86400_000)) if (!data.notifications.some((notice) => notice.userId === user.id && notice.bookingId === item.id && notice.kind === 'REMINDER')) pushNotification(user.id, 'REMINDER', '预约临近提醒', `${item.artistName} · ${item.serviceName}将于24小时内开始。`, { bookingId: item.id })
    notifications.value = clone(data.notifications.filter((item) => item.userId === user.id)); persistPortal()
  }
  async function readNotification(noticeId: string) { const user = assertAccount(); if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(); await api.markNotificationRead(noticeId); requireCurrentSession(generation) } else { const item = data.notifications.find((notice) => notice.id === noticeId && notice.userId === user.id); if (!item) throw new Error('通知不存在'); item.readAt = now(); persistPortal() }; await loadNotifications() }
  async function loadReminderSettings() { const generation = getSessionGeneration(); const settings = api.runtimeConfig.isDemo ? { enabled: false, templateId: '' } : await api.getReminderSettings(); if (isSessionCurrent(generation)) reminderSettings.value = settings }
  async function requestBookingReminder(bookingId: string) {
    assertAccount()
    const generation = getSessionGeneration()
    if (api.runtimeConfig.isDemo) throw new Error('演示模式提供应用内提醒，微信订阅提醒需真实环境')
    await loadReminderSettings()
    requireCurrentSession(generation)
    if (!reminderSettings.value.enabled || !reminderSettings.value.templateId || typeof wx === 'undefined' || !wx.requestSubscribeMessage) throw new Error('尚未配置微信订阅提醒，请查看应用内通知')
    const templateId = reminderSettings.value.templateId
    const response = await new Promise<Record<string, string>>((resolve, reject) => wx.requestSubscribeMessage({ tmplIds: [templateId], success: resolve, fail: reject }))
    requireCurrentSession(generation)
    const accepted = response[templateId] === 'accept'
    await api.subscribeBookingReminder(bookingId, accepted)
    if (!accepted) throw new Error('未授权订阅提醒，你仍可查看预约列表')
  }
  async function loadCampaigns() {
    const generation = ++campaignLoadGeneration
    const items = api.runtimeConfig.isDemo ? clone(data.campaigns.filter((item) => item.status === CampaignStatus.PUBLISHED && item.date >= bookingCalendarDate(now())).map((item) => ({ ...item, createdBy: '', assignedArtistIds: item.assignedArtistIds.filter((artistId) => context.artists.value.some((artist) => artist.id === artistId && artist.status === ReviewStatus.APPROVED && !artist.disabled && data.accounts.some((user) => user.id === artist.userId && user.status === AccountStatus.ACTIVE && hasVerifiedAccount(user, api.runtimeConfig.isBrowser)))) }))) : await api.listCampaigns()
    if (generation === campaignLoadGeneration) campaigns.value = items
  }
  async function loadOperations() {
    assertAccount('admin')
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), campaignGeneration = ++campaignLoadGeneration, loadGeneration = ++operationLoadGeneration; const [accounts, items] = await Promise.all([api.listManagedAccounts(), api.listCampaigns(true)]); if (isSessionCurrent(generation) && loadGeneration === operationLoadGeneration) { managedAccounts.value = accounts; if (campaignGeneration === campaignLoadGeneration) campaigns.value = items }; return }
    ensureDemoAccounts()
    managedAccounts.value = clone(data.accounts.map((user) => { const artist = context.artists.value.find((item) => item.userId === user.id); const workCount = artist ? context.works.value.filter((item) => item.artistId === artist.id).length : 0; const riskLabels = [!hasVerifiedAccount(user, api.runtimeConfig.isBrowser) ? '身份待验证' : '', artist && !workCount ? '暂无作品，需人工核查' : '', user.lastLoginAt && Date.parse(user.lastLoginAt) < Date.now() - 90 * 86400_000 ? '90天未登录，需人工核查' : ''].filter(Boolean); return { ...user, wechatBound: true, ...(artist ? { profileId: artist.id, displayName: artist.displayName } : {}), workCount, riskLabels } }))
    campaigns.value = clone(data.campaigns)
  }
  async function saveCampaign(value: CampaignInput) {
    const user = assertAccount('admin'), input = normalizeCampaignInput(value)
    if (!context.config.value.areas.some((area) => area.id === input.areaId && area.enabled) || !context.config.value.sceneTags.includes(input.scene)) throw new Error('活动地区或场景已变化')
    if (input.status === CampaignStatus.PUBLISHED && contentRiskFlags(`${input.title} ${input.description} ${input.sponsorName}`).length) throw new Error('活动含待核查的违规或引流线索，请修改后发布')
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.sendCampaign(input); requireCurrentSession(generation); await loadOperations(); return result }
    for (const artistId of input.assignedArtistIds) if (!context.artists.value.some((item) => item.id === artistId && item.status === ReviewStatus.APPROVED && !item.disabled && item.areaIds.includes(input.areaId))) throw new Error('仅可调配服务地区符合、审核通过且未停用的化妆师')
    const previous = input.id ? data.campaigns.find((item) => item.id === input.id) : undefined
    if (input.id && !previous) throw new Error('活动不存在')
    const item: Campaign = { ...input, id: previous?.id ?? id('campaign'), createdBy: previous?.createdBy ?? user.id, createdAt: previous?.createdAt ?? now(), updatedAt: now() }
    if (item.status === CampaignStatus.PUBLISHED) for (const artistId of item.assignedArtistIds.filter((artistId) => previous?.status !== CampaignStatus.PUBLISHED || !previous.assignedArtistIds.includes(artistId))) { const artist = context.artists.value.find((profile) => profile.id === artistId)!; pushNotification(artist.userId, 'CAMPAIGN', '收到活动调配邀请', `团队邀请你参与「${item.title}」，请先确认档期与服务安排。`, { campaignId: item.id }) }
    if (previous) Object.assign(previous, item); else data.campaigns.push(item)
    persistPortal(); await loadOperations(); return clone(item)
  }
  async function updateAccount(userId: string, status: AccountStatus, reason: string) {
    const actor = assertAccount('admin')
    if (![AccountStatus.ACTIVE, AccountStatus.DISABLED].includes(status) || reason.trim().length < 2 || reason.length > 200) throw new Error('请填写2至200字的账号处理依据')
    if (!api.runtimeConfig.isDemo) { const generation = getSessionGeneration(), result = await api.changeManagedAccount(userId, status, reason); requireCurrentSession(generation); await Promise.all([loadOperations(), context.refreshPublicCatalog?.()]); return result }
    if (userId === actor.id) throw new Error('不能停用当前管理账号')
    const user = data.accounts.find((item) => item.id === userId); if (!user) throw new Error('账号不存在')
    if (user.role === UserRole.ADMIN) throw new Error('管理账号需由运营方核对处理')
    user.status = status; user.disabledReason = status === AccountStatus.DISABLED ? reason.trim() : undefined
    const artist = context.artists.value.find((item) => item.userId === userId)
    if (artist) { artist.disabled = status === AccountStatus.DISABLED; artist.status = status === AccountStatus.DISABLED ? ReviewStatus.DISABLED : ReviewStatus.DRAFT; artist.rejectReason = reason.trim(); artist.updatedAt = now() }
    persistPortal(); await loadOperations(); return clone(user)
  }
  return { account, registered, identityVerified, phoneVerificationPending, setPhoneVerificationPending, portalRole, bookings, availability, clients, notifications, campaigns, managedAccounts, reminderSettings, getSessionGeneration, isSessionCurrent, hydratePortal, establishAccount, establishDemoAccount, clearPrivatePortal, resetPortal, persistPortal, setPortalRole, assertAccount, signInAsConsumer, bindPhone, bindPhoneDemo, bindEmailDemo, savePersonalProfile, loadBookings, createBooking, updateBooking, getPublicAvailabilitySnapshot, loadAvailability, saveAvailability, deleteAvailability, loadClients, saveClient, deleteClient, loadNotifications, readNotification, loadReminderSettings, requestBookingReminder, loadCampaigns, loadOperations, saveCampaign, updateAccount, contentRiskFlags }
}

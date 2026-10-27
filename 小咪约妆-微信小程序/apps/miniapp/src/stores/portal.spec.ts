import { DEMO_LEGAL_SERVICE_STATUS } from '@makeup-tool/validation'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, BookingStatus, CampaignStatus, ReviewStatus, type BookingInput } from '@makeup-tool/contracts'
import { getLegalDocument, toBookingInstant } from '@makeup-tool/validation'
import { useMakeupToolStore } from './makeupTool'
import { configureLegalAccount, createDemoLegalConsent, withdrawLocalLegalConsent } from '@/services/legalConsent'

vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), runtimeConfig: { isDemo: true, isApi: false, isCloud: false, allowAdminDemo: true }, clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), setPendingPhoneVerification: vi.fn() }))
let storage: Map<string, unknown>
const input: BookingInput = { artistId: 'artist-peach', serviceId: 'peach-daily', consumerName: '演示客户', startAt: toBookingInstant('2026-10-11', '09:00'), endAt: toBookingInstant('2026-10-11', '10:00'), people: 1, location: '演示工作室', notes: '演示偏好', contactConfirmed: true, archiveConsent: true }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-09T00:00:00+08:00'))
  storage = new Map(); vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))), removeStorageSync: (key: string) => storage.delete(key), showToast: vi.fn() }); setActivePinia(createPinia())
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
async function consumer() { const store = useMakeupToolStore(); store.hydrate(); await store.signInAsConsumer(); store.bindPhoneDemo('13800000000'); await store.savePersonalProfile({ nickname: '演示消费者', avatar: '', bio: '', gender: 'female' }); return store }
function admin(store: ReturnType<typeof useMakeupToolStore>) { store.signOut(); store.signInAsAdminDemo(); store.bindPhoneDemo('13800000000') }

function bookingConsent(store: ReturnType<typeof useMakeupToolStore>)
{
  configureLegalAccount(() => store.account)
  const document = getLegalDocument('BOOKING_SERVICE')
  return createDemoLegalConsent(
  {
    scene: document.scene,
    documentId: document.id,
    version: document.version,
    contentHash: document.contentHash,
    serviceContextHash: DEMO_LEGAL_SERVICE_STATUS.serviceContextHash,
    accepted: true,
    adultConfirmed: true,
    dataProcessingConfirmed: true,
    clientPlatform: 'wechat',
  }).id
}

function createConsentedBooking(store: ReturnType<typeof useMakeupToolStore>, value: BookingInput)
{
  return store.createBooking({ ...value, consentReceiptId: bookingConsent(store) })
}

function updateConsentedBooking(store: ReturnType<typeof useMakeupToolStore>, id: string, status: BookingStatus, reason = '')
{
  const consentReceiptId = status === BookingStatus.CONFIRMED ? bookingConsent(store) : undefined
  return store.updateBooking(id, status, reason, consentReceiptId)
}

describe('三端可运行演示闭环', () => {
  it('未绑定手机号无法预约，游客/消费者不能进入管理员或写客户档案', async () => { const store = useMakeupToolStore(); await store.signInAsConsumer(); await expect(createConsentedBooking(store, input)).rejects.toThrow('手机号'); store.bindPhoneDemo('13800000000'); expect(() => store.setPortalRole('admin')).toThrow('权限'); await expect(store.loadClients()).rejects.toThrow('化妆师'); await expect(store.reviewWork('work-01', ReviewStatus.HIDDEN, '演示核查')).rejects.toThrow('权限') })
  it('服务时长校验通过后并发双击只创建一次，消费者不能代替化妆师确认', async () => { const store = await consumer(); const service = store.artists.find((artist) => artist.id === input.artistId)!.services[0]!; service.durationMinutes = 90; await expect(createConsentedBooking(store, input)).rejects.toThrow('时长'); service.durationMinutes = 60; const result = await Promise.allSettled([createConsentedBooking(store, input), createConsentedBooking(store, input)]); expect(result.filter((item) => item.status === 'fulfilled')).toHaveLength(1); expect(store.bookings).toHaveLength(1); await expect(updateConsentedBooking(store, store.bookings[0]!.id, BookingStatus.CONFIRMED)).rejects.toThrow('身份') })
  it('跨端确认产生状态通知，公开日历不含客户姓名/电话/私有备注', async () => { const store = await consumer(); const created = await createConsentedBooking(store, input); await store.loadAvailability('artist-peach'); expect(JSON.stringify(store.availability)).not.toContain('演示客户'); expect(JSON.stringify(store.availability)).not.toContain('13800000000'); expect(store.availability[0]?.publisherUserId).toBe(''); store.signOut(); expect(store.bookings).toEqual([]); expect(store.notifications).toEqual([]); await store.signInAsPublisher(); await store.loadBookings('artist'); expect(store.bookings[0]?.id).toBe(created.id); await updateConsentedBooking(store, created.id, BookingStatus.CONFIRMED); await store.loadNotifications(); expect(store.notifications.some((item) => item.kind === 'BOOKING_NEW')).toBe(true); await store.signInAsConsumer(); await store.loadBookings('consumer'); expect(store.bookings[0]?.status).toBe(BookingStatus.CONFIRMED); await store.loadNotifications(); expect(store.notifications.some((item) => item.kind === 'BOOKING_STATUS')).toBe(true) })
  it('消费者取消释放档期，休息时间只能化妆师添加并保持私有备注', async () => { const store = await consumer(); const created = await createConsentedBooking(store, input); await updateConsentedBooking(store, created.id, BookingStatus.CANCELLED, '行程调整'); await createConsentedBooking(store, input); await store.signInAsPublisher(); await expect(store.saveAvailability({ startAt: input.startAt, endAt: input.endAt, note: '私有备注' })).rejects.toThrow('已有'); const block = await store.saveAvailability({ startAt: toBookingInstant('2026-10-11', '13:00'), endAt: toBookingInstant('2026-10-11', '15:00'), note: '个人私有安排' }); await store.signInAsConsumer(); await store.loadAvailability('artist-peach'); expect(JSON.stringify(store.availability)).not.toContain('个人私有安排'); await expect(store.deleteAvailability(block.id)).rejects.toThrow('化妆师'); await expect(createConsentedBooking(store, { ...input, startAt: block.startAt, endAt: block.endAt })).rejects.toThrow('占用') })
  it('客户档案从未授权预约导入时被拒绝，授权档案退出后清空', async () => { const store = await consumer(); const created = await createConsentedBooking(store, { ...input, archiveConsent: false }); await store.signInAsPublisher(); const record = { sourceBookingId: created.id, name: '演示客户', phone: '', wechatId: '', preferences: '自然底妆', preparationNotes: '提前准备', consentConfirmed: true }; await expect(store.saveClient(record)).rejects.toThrow('未授权'); await store.saveClient({ ...record, sourceBookingId: undefined }); expect(store.clients).toHaveLength(1); store.signOut(); expect(store.clients).toEqual([]); await store.signInAsConsumer(); await expect(store.loadClients()).rejects.toThrow('化妆师') })
  it('超时未接受自动关闭，不能晚确认且预约时段重新开放', async () => { const store = await consumer(); const created = await createConsentedBooking(store, input); vi.setSystemTime(new Date('2026-10-10T00:01:00+08:00')); await store.loadBookings(); expect(store.bookings[0]?.status).toBe(BookingStatus.DECLINED); await store.signInAsPublisher(); await expect(updateConsentedBooking(store, created.id, BookingStatus.CONFIRMED)).rejects.toThrow('状态'); await store.signInAsConsumer(); await createConsentedBooking(store, input); expect(store.bookings.filter((item) => item.status === BookingStatus.REQUESTED)).toHaveLength(1) })
  it('已确认临期提醒去重，消费者记录刷新后仍保留', async () => { const store = await consumer(); const created = await createConsentedBooking(store, input); await store.signInAsPublisher(); await updateConsentedBooking(store, created.id, BookingStatus.CONFIRMED); await store.signInAsConsumer(); vi.setSystemTime(new Date('2026-10-10T10:00:00+08:00')); await store.loadNotifications(); await store.loadNotifications(); expect(store.notifications.filter((item) => item.kind === 'REMINDER')).toHaveLength(1); setActivePinia(createPinia()); const reopened = useMakeupToolStore(); reopened.hydrate(); expect(reopened.account?.id).toBe('demo-consumer'); await reopened.loadBookings(); expect(reopened.bookings[0]?.id).toBe(created.id) })
  it('广告发布带赞助标识和资源邀请，草稿及过期活动不公开且创建者脱敏', async () => { const store = await consumer(); admin(store); await store.loadOperations(); const campaign = { title: '校园社团演出妆造', areaId: 'sysu-zhuhai', scene: '舞台演出', date: '2026-10-20', people: 20, description: '演示活动，由团队联系化妆师确认可服务时段。', sponsorName: '演示社团', isSponsored: true, status: CampaignStatus.DRAFT, assignedArtistIds: ['artist-peach'] }; const saved = await store.saveCampaign(campaign); await store.loadCampaigns(); expect(store.campaigns).toEqual([]); await store.saveCampaign({ ...campaign, id: saved.id, status: CampaignStatus.PUBLISHED }); await store.signInAsPublisher(); await store.loadNotifications(); expect(store.notifications.some((item) => item.kind === 'CAMPAIGN')).toBe(true); await store.signInAsConsumer(); await store.loadCampaigns(); expect(store.campaigns[0]?.isSponsored).toBe(true); expect(store.campaigns[0]?.createdBy).toBe(''); vi.setSystemTime(new Date('2026-10-21T00:00:00+08:00')); await store.loadCampaigns(); expect(store.campaigns).toEqual([]) })
  it('停用账号保留履约记录并阻止新操作，恢复后资料重新审核', async () => { const store = await consumer(); await createConsentedBooking(store, input); admin(store); await store.updateAccount('user-peach', AccountStatus.DISABLED, '演示账号核查'); expect(store.getPublicArtist('artist-peach')).toBeUndefined(); await store.signInAsConsumer(); await store.loadBookings(); expect(store.bookings[0]?.status).toBe(BookingStatus.REQUESTED); await expect(createConsentedBooking(store, { ...input, startAt: toBookingInstant('2026-10-11', '12:00'), endAt: toBookingInstant('2026-10-11', '13:00') })).rejects.toThrow('不可预约'); await expect(store.signInAsPublisher()).rejects.toThrow('停用'); admin(store); await store.updateAccount('user-peach', AccountStatus.ACTIVE, '核查完成恢复'); expect(store.artists.find((item) => item.id === 'artist-peach')?.status).toBe(ReviewStatus.DRAFT) })
})


describe('Demo gender policy enforcement', () => {
  it('allows browsing without self-report but requires an explicit choice before a new booking', async () => {
    const store = useMakeupToolStore(); store.hydrate(); await store.signInAsConsumer(); store.bindPhoneDemo('13800000000')
    expect(store.publicArtists.length).toBeGreaterThan(0)
    await expect(createConsentedBooking(store, input)).rejects.toThrow('本人性别')
    await expect(store.savePersonalProfile({ nickname: '测试用户', avatar: '', bio: '' })).rejects.toThrow('本人性别')
    await store.savePersonalProfile({ nickname: '测试用户', avatar: '', bio: '', gender: 'male' })
    await expect(createConsentedBooking(store, input)).rejects.toThrow('仅接同性')
    store.artists.find(artist => artist.id === input.artistId)!.serviceGenderScope = 'all'
    expect((await createConsentedBooking(store, input)).status).toBe(BookingStatus.REQUESTED)
  })
  it('rechecks changed range or missing identity on acceptance and preserves cancellation', async () => {
    const store = await consumer(); const booking = await createConsentedBooking(store, input)
    await store.signInAsPublisher()
    await store.savePersonalProfile({ nickname: '演示化妆师', avatar: '', bio: '', gender: 'male' })
    await expect(updateConsentedBooking(store, booking.id, BookingStatus.CONFIRMED)).rejects.toThrow('仅接同性')
    expect(store.currentPublisher?.gender).toBe('male')
    await store.signInAsConsumer()
    expect((await updateConsentedBooking(store, booking.id, BookingStatus.CANCELLED, '沟通调整')).status).toBe(BookingStatus.CANCELLED)
  })
})


it('a manager cannot inherit or mutate the previous artist identity', async () => {
  const store = await consumer(); await store.signInAsPublisher()
  const originalGender = store.artists.find(artist => artist.id === 'artist-peach')!.gender
  expect(store.currentPublisher?.gender).toBe(originalGender)
  admin(store)
  expect(store.currentPublisher).toBeUndefined()
  expect(store.artists.find(artist => artist.id === 'artist-peach')!.gender).toBe(originalGender)
})


it('保存按人服务费和已确认需求，重开后不随化妆师参考价变化而改写', async () =>
{
  const store = await consumer()
  const service = store.artists.find((artist) => artist.id === input.artistId)!.services[0]!
  service.referencePrice = 100
  service.priceUnit = '人'
  service.maxPeople = 2
  const demandSnapshot =
  {
    areaId: store.artists.find((artist) => artist.id === input.artistId)!.areaIds[0]!,
    scene: '',
    style: '',
    people: 2,
    date: '2026-10-11',
    finishTime: '10:00',
    notes: '已核对发型需求',
  }
  const booking = await createConsentedBooking(store, { ...input, people: 2, demandSnapshot })
  expect(booking.feeEstimate?.breakdown).toMatchObject(
  {
    baseAmountCents: 20000,
    consumerPayableCents: 21000,
    artistReceivableCents: 19000,
    platformFeeCents: 2000,
  })
  expect(booking.paymentStatus).toBe('NOT_ENABLED')
  service.referencePrice = 999
  demandSnapshot.notes = '本地对象已改变'
  setActivePinia(createPinia())
  const reopened = useMakeupToolStore()
  reopened.hydrate()
  await reopened.loadBookings()
  expect(reopened.bookings[0]?.feeEstimate).toEqual(booking.feeEstimate)
  expect(reopened.bookings[0]?.demandSnapshot?.notes).toBe('已核对发型需求')
})


describe('预约双方的独立成年与协议确认', () =>
{
  it('拒绝缺失、撤回和跨账户凭证，失败时不创建预约', async () =>
  {
    const store = await consumer()
    await expect(store.createBooking(input)).rejects.toThrow('协议')
    const revokedId = bookingConsent(store)
    withdrawLocalLegalConsent(revokedId)
    await expect(store.createBooking({ ...input, consentReceiptId: revokedId })).rejects.toThrow('协议')
    await store.signInAsPublisher()
    const otherAccountId = bookingConsent(store)
    await store.signInAsConsumer()
    await expect(store.createBooking({ ...input, consentReceiptId: otherAccountId })).rejects.toThrow('协议')
    expect(store.bookings).toHaveLength(0)
  })

  it('消费者凭证绑定单次预约，化妆师须使用自己的新凭证接约', async () =>
  {
    const store = await consumer()
    const consumerReceiptId = bookingConsent(store)
    const booking = await store.createBooking({ ...input, consentReceiptId: consumerReceiptId })
    await store.updateBooking(booking.id, BookingStatus.CANCELLED, '调整时间')
    await expect(store.createBooking({ ...input, consentReceiptId: consumerReceiptId })).rejects.toThrow('另一预约')
    const nextBooking = await createConsentedBooking(store, input)
    await store.signInAsPublisher()
    await expect(store.updateBooking(nextBooking.id, BookingStatus.CONFIRMED)).rejects.toThrow('协议')
    await expect(store.updateBooking(nextBooking.id, BookingStatus.CONFIRMED, '', consumerReceiptId)).rejects.toThrow('协议')
    const providerReceiptId = bookingConsent(store)
    const accepted = await store.updateBooking(nextBooking.id, BookingStatus.CONFIRMED, '', providerReceiptId)
    expect(accepted.providerConsentReceiptId).toBe(providerReceiptId)
    expect(accepted.consentReceiptId).toBe(nextBooking.consentReceiptId)
  })

  it('撤回未使用确认后仍可取消历史预约或婉拒接约', async () =>
  {
    const store = await consumer()
    const booking = await createConsentedBooking(store, input)
    withdrawLocalLegalConsent(booking.consentReceiptId!)
    expect((await store.updateBooking(booking.id, BookingStatus.CANCELLED, '不再需要')).status).toBe(BookingStatus.CANCELLED)
    const nextBooking = await createConsentedBooking(store, input)
    await store.signInAsPublisher()
    expect((await store.updateBooking(nextBooking.id, BookingStatus.DECLINED, '无法服务')).status).toBe(BookingStatus.DECLINED)
  })
})

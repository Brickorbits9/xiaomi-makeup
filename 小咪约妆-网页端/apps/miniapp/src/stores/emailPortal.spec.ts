import { DEMO_LEGAL_SERVICE_STATUS } from '@makeup-tool/validation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AccountStatus, BookingStatus, CampaignStatus, ReviewStatus, UserRole, type BookingInput } from '@makeup-tool/contracts'
import { getLegalDocument, toBookingInstant } from '@makeup-tool/validation'
import { useMakeupToolStore } from './makeupTool'
import { configureLegalAccount, createDemoLegalConsent } from '@/services/legalConsent'
import { hasVerifiedAccount } from '@/utils/accountVerification'

vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), runtimeConfig: { isBrowser: true, isDemo: true, isApi: false, isCloud: false, allowAdminDemo: true }, clearSession: vi.fn(), setSessionInvalidationHandler: vi.fn(), hasPendingPhoneVerification: vi.fn(() => false), setPendingPhoneVerification: vi.fn() }))
let storage: Map<string, unknown>
const booking: BookingInput = { artistId: 'artist-peach', serviceId: 'peach-daily', consumerName: '邮箱演示消费者', startAt: toBookingInstant('2026-10-15', '09:00'), endAt: toBookingInstant('2026-10-15', '10:00'), people: 1, location: '本机演示地点', notes: '', contactConfirmed: true, archiveConsent: true }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-13T00:00:00+08:00'))
  setActivePinia(createPinia()); storage = new Map()
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) || '', setStorageSync: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))), removeStorageSync: (key: string) => storage.delete(key), showToast: vi.fn() })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
async function emailRole(store: ReturnType<typeof useMakeupToolStore>, role: 'consumer' | 'artist' | 'admin') {
  store.signOut()
  if (role === 'admin') store.signInAsAdminDemo(); else await store.signInForClient(role)
  store.bindEmailDemo(`${role}@example.invalid`)
  if (role === 'consumer') await store.savePersonalProfile({ nickname: '邮箱演示消费者', avatar: '', bio: '', gender: 'female' })
  expect(store.registered).toBe(true); expect(store.account?.emailBound).toBe(true); expect(store.account?.phoneBound).toBe(false)
}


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
    clientPlatform: 'web',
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

describe('email-only browser business routes', () => {
  it('permits verified email only in browser mode and still rejects an unverified account or native email-only state', () => {
    expect(hasVerifiedAccount({ phoneBound: false, emailBound: true }, true)).toBe(true)
    expect(hasVerifiedAccount({ phoneBound: false, emailBound: true }, false)).toBe(false)
    expect(hasVerifiedAccount({ phoneBound: false, emailBound: false }, true)).toBe(false)
    expect(hasVerifiedAccount(null, true)).toBe(false)
    const store = useMakeupToolStore(); store.establishAccount({ id: 'disabled', role: UserRole.ADMIN, status: AccountStatus.DISABLED, phoneBound: false, emailBound: true, createdAt: '2026-10-13T00:00:00Z' })
    expect(store.registered).toBe(false); expect(() => store.assertAccount()).toThrow('停用')
  })
  it('supports browsing, favorites, booking, accepting, calendar and authorized client archives without a phone', async () => {
    const store = useMakeupToolStore(); store.hydrate(); await emailRole(store, 'consumer')
    expect(store.publicWorks.length).toBeGreaterThan(0)
    await store.toggleFavorite('work-01'); expect(store.isFavorite('work-01')).toBe(true)
    const sent = await createConsentedBooking(store, booking)
    expect(sent.contactPhone).toBe(''); expect(sent.contactEmail).toBe('demo-consumer@example.invalid')
    await expect(store.loadClients()).rejects.toThrow('化妆师'); expect(() => store.setPortalRole('admin')).toThrow('权限')
    await emailRole(store, 'artist'); await store.loadBookings('artist')
    await updateConsentedBooking(store, sent.id, BookingStatus.CONFIRMED)
    expect(store.bookings.find(item => item.id === sent.id)?.status).toBe(BookingStatus.CONFIRMED)
    await store.loadAvailability(); await store.loadNotifications()
    expect(store.notifications.some(item => item.bookingId === sent.id)).toBe(true)
    const client = await store.saveClient({ sourceBookingId: sent.id, name: booking.consumerName, phone: '', wechatId: '', preferences: '自然妆', preparationNotes: '', consentConfirmed: true })
    expect(client.phone).toBe(''); expect(client.publisherUserId).toBe('user-peach')
    await emailRole(store, 'consumer'); await store.loadBookings('consumer')
    expect(store.bookings.find(item => item.id === sent.id)?.status).toBe(BookingStatus.CONFIRMED)
    await store.loadAvailability('artist-peach')
    expect(JSON.stringify(store.availability)).not.toContain('@example.invalid')
  })
  it('supports administrator review, user management and campaign resources under email-only verification', async () => {
    const store = useMakeupToolStore(); store.hydrate(); await emailRole(store, 'admin')
    await store.reviewProfile('artist-pending', ReviewStatus.APPROVED, '演示审核通过')
    expect(store.artists.find(item => item.id === 'artist-pending')?.status).toBe(ReviewStatus.APPROVED)
    await store.loadOperations(); expect(store.managedAccounts.length).toBeGreaterThan(0)
    const saved = await store.saveCampaign({ title: '邮箱演示活动', areaId: 'sysu-zhuhai', scene: '日常', date: '2026-10-20', people: 8, description: '本机演示，不是真实活动。', sponsorName: '', isSponsored: false, status: CampaignStatus.PUBLISHED, assignedArtistIds: ['artist-peach'] })
    expect(saved.assignedArtistIds).toEqual(['artist-peach'])
    await emailRole(store, 'artist'); await store.loadCampaigns()
    expect(store.campaigns.some(item => item.id === saved.id)).toBe(true)
    await expect(store.updateAccount('demo-consumer', AccountStatus.DISABLED, '演示核查')).rejects.toThrow('权限')
  })
})

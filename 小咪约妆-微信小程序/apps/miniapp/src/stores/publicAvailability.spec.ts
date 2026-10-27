import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountStatus, BookingStatus, UserRole } from '@makeup-tool/contracts'
import { demoArtists, demoConfig } from '@/data/seed'
import { createPortalState } from './portal'

vi.mock('@/services/api', async () => ({ ...(await vi.importActual<typeof import('@/services/legalConsent')>('@/services/legalConsent')), runtimeConfig: { isDemo: true } }))

const date = '2026-10-20'
const startAt = '2026-10-20T02:00:00.000Z'
const endAt = '2026-10-20T03:00:00.000Z'
let storage: Map<string, unknown>

function state(disabled = false, bookingChanges: Record<string, unknown> = {}, withBlock = true)
{
  const artist = structuredClone(demoArtists[0]!)
  storage.set('makeup-tool-portals-v2', { accounts: [{ id: artist.userId, status: disabled ? AccountStatus.DISABLED : AccountStatus.ACTIVE }], bookings: [{ id: 'private-booking', artistId: artist.id, startAt, endAt, status: BookingStatus.REQUESTED, consumerName: '私密客户', contactPhone: '13812345678', ...bookingChanges }], blocks: withBlock ? [{ id: 'private-block', artistId: artist.id, publisherUserId: 'private-owner', startAt, endAt, note: '私人工作安排' }] : [], clients: [], notifications: [], campaigns: [], account: null, portalRole: 'consumer' })
  const portal = createPortalState({ signedIn: ref(false), sessionRole: ref(UserRole.CONSUMER), currentPublisherId: ref(''), artists: ref([artist]), works: ref([]), config: ref(structuredClone(demoConfig)) })
  portal.hydratePortal()
  return { portal, artist }
}

beforeEach(() =>
{
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-19T12:00:00+08:00'))
  storage = new Map()
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key) ?? '', setStorageSync: (key: string, value: unknown) => storage.set(key, structuredClone(value)) })
})
afterEach(() =>
{
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('演示公开档期快照', () =>
{
  it('只读原始数据，不覆盖工作台日历，不返回客户或实体标识', async () =>
  {
    const { portal, artist } = state()
    const before = structuredClone(storage)
    const snapshot = await portal.getPublicAvailabilitySnapshot([artist.id], date)
    expect(snapshot.artists).toEqual([{ artistId: artist.id, checked: true, busy: [{ startAt, endAt }] }])
    expect(JSON.stringify(snapshot)).not.toMatch(/私密|私人|private-booking|private-block|private-owner|13812345678/)
    expect(portal.availability.value).toEqual([])
    expect(storage).toEqual(before)
  })
  it('停用账号与不存在的化妆师不返回可用结论', async () =>
  {
    const { portal, artist } = state(true)
    const snapshot = await portal.getPublicAvailabilitySnapshot([artist.id, 'not-found'], date)
    expect(snapshot.artists).toEqual([{ artistId: artist.id, checked: false, busy: [] }, { artistId: 'not-found', checked: false, busy: [] }])
  })
})


it('演示只读快照在到期边界排除申请，不改变状态或持久化记录', async () =>
{
  const at = Date.now()
  for (const [changes, occupied] of [
    [{ createdAt: new Date(at - 3600_000).toISOString(), expiresAt: new Date(at).toISOString() }, false],
    [{ createdAt: new Date(at - 3600_000).toISOString(), expiresAt: new Date(at + 1).toISOString() }, true],
    [{ createdAt: new Date(at - 86400_000).toISOString() }, false],
    [{ createdAt: new Date(at - 86400_000 + 1).toISOString() }, true],
    [{ createdAt: new Date(at - 86400_000).toISOString(), expiresAt: new Date(at - 1).toISOString(), status: BookingStatus.CONFIRMED }, true],
  ] as const)
  {
    const { portal, artist } = state(false, changes, false)
    const before = structuredClone(storage)
    const snapshot = await portal.getPublicAvailabilitySnapshot([artist.id], date)
    expect(snapshot.artists[0]?.busy.length).toBe(occupied ? 1 : 0)
    expect(storage).toEqual(before)
  }
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorCode, UserRole } from '@makeup-tool/contracts'

const memory = vi.hoisted(() => {
  const collections = new Map<string, Map<string, Record<string, unknown>>>()
  let tail = Promise.resolve()
  const state = { subject: 'trusted-platform-uid', user: undefined as { id: string; role: string; phoneBoundAt?: string; emailBoundAt?: string } | undefined, disabled: false, fault: '', lookups: 0 }
  const records = (name: string) => { if (!collections.has(name)) collections.set(name, new Map()); return collections.get(name)! }
  const database = {
    collection(name: string) {
      return { doc(id: string) { return {
        async get() { state.lookups++; if (state.fault === name) throw new Error('storage unavailable'); const data = records(name).get(id); if (!data) throw new Error('document does not exist'); return { data: structuredClone(data) } },
        async set({ data }: { data: Record<string, unknown> }) { if (state.fault === name) throw new Error('storage unavailable'); records(name).set(id, structuredClone(data)); return { data: {} } },
      } } }
    },
    async runTransaction<T>(handler: (transaction: unknown) => Promise<T>) {
      const previous = tail
      let release = () => {}
      tail = new Promise<void>((resolve) => { release = resolve })
      await previous
      const snapshot = structuredClone(collections)
      try { return await handler(database) }
      catch (error) { collections.clear(); for (const [name, items] of snapshot) collections.set(name, items); throw error }
      finally { release() }
    },
  }
  return { collections, records, database, state }
})
vi.mock('./runtime', () => {
  class AppError extends Error { constructor(public code: ErrorCode, message: string) { super(message) } }
  const currentUser = async () => {
    if (memory.state.disabled) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已停用')
    if (!memory.state.user) throw new AppError(ErrorCode.AUTH_REQUIRED, '请登录')
    return memory.state.user
  }
  return {
    AppError, db: memory.database, currentIdentity: async () => ({ subject: memory.state.subject }), currentUser,
    requireRole: async (role: string) => { const user = await currentUser(); if (user.role !== role) throw new AppError(ErrorCode.PERMISSION_DENIED, '无权限'); return user },
    requireVerifiedIdentity: (user: { phoneBoundAt?: string; emailBoundAt?: string }) => { if (!user.phoneBoundAt && !user.emailBoundAt) throw new AppError(ErrorCode.PERMISSION_DENIED, '请验证账号') },
    createMain: (handler: (action: string, payload: Record<string, unknown>) => unknown) => (event: { action: string; payload: Record<string, unknown> }) => handler(event.action, event.payload),
  }
})
import { analyticsDay, normalizeAnalyticsDay, parseBrowserMetric, readAnalyticsSummary, recordMetric, reportBrowserMetric } from './analytics'
import { main } from '../functions/analytics/index'

const at = new Date('2026-10-13T01:00:00.000Z')
const metric = (eventId = 'abcdefghijklmnop') => ({ type: 'page_view' as const, page: 'pages/home/index', source: 'campus' as const, eventId })
beforeEach(() => {
  vi.stubEnv('ANALYTICS_HASH_SECRET', 'private-test-only-32-character-hmac-secret')
  vi.stubEnv('ANALYTICS_VISITOR_MINUTE_LIMIT', '30')
  vi.stubEnv('ANALYTICS_GLOBAL_DAILY_LIMIT', '30000')
  memory.collections.clear(); memory.state.subject = 'trusted-platform-uid'; memory.state.user = undefined; memory.state.disabled = false; memory.state.fault = ''; memory.state.lookups = 0
})

describe('privacy-preserving operating metrics', () => {
  it('uses Beijing dates across UTC midnight and does not retain URL, phone or face content', async () => {
    expect(analyticsDay(new Date('2026-10-12T16:00:00.000Z'))).toBe('2026-10-13')
    expect(analyticsDay(new Date('2026-10-12T15:59:59.999Z'))).toBe('2026-10-12')
    await reportBrowserMetric('raw-openid-13800000001', metric(), 'business-account-id', at)
    const all = JSON.stringify([...memory.collections].map(([name, items]) => [name, [...items]]))
    expect(all).not.toContain('raw-openid'); expect(all).not.toContain('13800000001'); expect(all).not.toContain('business-account-id'); expect(all).not.toContain('pages/home/index')
    for (const extra of [{ photo: 'selfie' }, { preferences: '喜欢自然妆' }, { phone: '13800000001' }, { visitorId: 'forged-id' }]) expect(() => parseBrowserMetric({ ...metric(), ...extra })).toThrow('不支持')
    expect(() => parseBrowserMetric({ ...metric(), page: 'pages/home/index?phone=13800000001' })).toThrow()
    expect(() => parseBrowserMetric({ ...metric(), type: 'registration' })).toThrow()
    expect(parseBrowserMetric({ ...metric(), source: '13800000001' }).source).toBe('other')
  })

  it('atomically deduplicates retries, daily visitors and signed-in active users', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => reportBrowserMetric('visitor-a', metric(), 'user-a', at)))
    expect(results.filter((result) => result.accepted)).toHaveLength(1)
    await reportBrowserMetric('visitor-a', metric('different-event-0001'), 'user-a', at)
    await reportBrowserMetric('visitor-b', metric('different-event-0002'), 'user-a', at)
    const aggregate = memory.records('analyticsDaily').get('2026-10-13')!
    expect(aggregate).toMatchObject({ pageViews: 3, visitors: 2, activeUsers: 1 })
    expect((aggregate.sources as Record<string, unknown>).campus).toMatchObject({ pageViews: 3, visitors: 2 })
    await reportBrowserMetric('visitor-a', metric(), 'user-a', new Date(at.getTime() + 86400_000))
    expect(memory.records('analyticsDaily').get('2026-10-14')).toMatchObject({ pageViews: 1, visitors: 1, activeUsers: 1 })
    const keys = [...memory.records('analyticsVisitors').keys()]
    expect(keys.filter((value) => value.includes('2026-10-13'))[0]?.slice(-64)).not.toBe(keys.filter((value) => value.includes('2026-10-14'))[0]?.slice(-64))
  })

  it('limits one identity per minute and the whole application daily without partial writes', async () => {
    vi.stubEnv('ANALYTICS_VISITOR_MINUTE_LIMIT', '2')
    await reportBrowserMetric('visitor-a', metric('event-000000000001'), undefined, at)
    await reportBrowserMetric('visitor-a', metric('event-000000000002'), undefined, at)
    await expect(reportBrowserMetric('visitor-a', metric('event-000000000003'), undefined, at)).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED })
    expect(memory.records('analyticsDaily').get('2026-10-13')?.pageViews).toBe(2)
    vi.stubEnv('ANALYTICS_GLOBAL_DAILY_LIMIT', '2')
    await expect(reportBrowserMetric('visitor-b', metric('event-000000000004'), undefined, at)).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED })
    expect(memory.records('analyticsDedupe').size).toBe(2)
  })

  it('counts only server-confirmed business outcomes and calculates cross-day cohorts once', async () => {
    await recordMetric('registration', 'user-a', 'user-a', at)
    await recordMetric('registration', 'user-a', 'user-a', new Date(at.getTime() + 86400_000))
    await recordMetric('booking_requested', 'user-a', 'booking-1', at)
    await recordMetric('booking_requested', 'user-b', 'booking-2', at)
    const next = new Date(at.getTime() + 86400_000)
    await recordMetric('booking_confirmed', 'artist-a', 'booking-1', next)
    await recordMetric('booking_confirmed', 'artist-a', 'booking-1', next)
    expect(memory.records('analyticsDaily').get('2026-10-13')).toMatchObject({ registrations: 1, bookingRequested: 2, bookingConfirmed: 0, cohortConfirmed: 1 })
    expect(memory.records('analyticsDaily').get('2026-10-14')).toMatchObject({ registrations: 0, bookingConfirmed: 1, cohortConfirmed: 0 })
    const summary = await readAnalyticsSummary(7, next)
    expect(summary.bookingConfirmationRate).toBe(0.5)
    expect(summary.totals).toMatchObject({ registrations: 1, bookingRequested: 2, bookingConfirmed: 1, cohortConfirmed: 1 })
    const all = JSON.stringify([...memory.collections].map(([name, items]) => [name, [...items]]))
    expect(all).not.toContain('user-a'); expect(all).not.toContain('artist-a'); expect(all).not.toContain('booking-1')
  })

  it('keeps business hooks non-fatal during analytics outages and logs no personal data', async () => {
    memory.state.fault = 'analyticsDaily'
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(recordMetric('booking_requested', 'private-user', 'private-booking', at)).resolves.toBeUndefined()
    expect(warning).toHaveBeenCalledWith(JSON.stringify({ level: 'warn', code: 'ANALYTICS_WRITE_FAILED', metric: 'booking_requested' }))
    expect(memory.records('analyticsDedupe').size).toBe(0)
    warning.mockRestore()
  })

  it('deduplicates fulfillment outcomes by booking and type across actors, retries and dates', async () =>
  {
    await recordMetric('booking_requested', 'consumer-private', 'cancelled-private', at)
    await recordMetric('booking_confirmed', 'artist-private', 'cancelled-private', at)
    await recordMetric('booking_cancelled', 'consumer-private', 'cancelled-private', at)
    await Promise.all(Array.from({ length: 8 }, (_, index) => recordMetric('booking_completed', `artist-private-${index}`, 'completed-private', at)))
    await recordMetric('booking_declined', 'artist-private', 'declined-private', at)
    const next = new Date(at.getTime() + 86400_000)
    await recordMetric('booking_completed', 'other-private', 'completed-private', next)
    await recordMetric('booking_cancelled', 'other-private', 'cancelled-private', next)
    await recordMetric('booking_declined', 'other-private', 'declined-private', next)
    const summary = await readAnalyticsSummary(7, next)
    expect(summary.totals).toMatchObject({ bookingRequested: 1, bookingConfirmed: 1, cohortConfirmed: 1, bookingCompleted: 1, bookingCancelled: 1, bookingDeclined: 1 })
    expect(summary.bookingConfirmationRate).toBe(1)
    expect(summary.days.at(-1)).toMatchObject({ bookingCompleted: 0, bookingCancelled: 0, bookingDeclined: 0 })
    const all = JSON.stringify([...memory.collections].map(([name, items]) => [name, [...items]]))
    expect(all).not.toMatch(/consumer-private|artist-private|other-private|completed-private|cancelled-private|declined-private|income|revenue|feeEstimate/)
    expect([...memory.collections.keys()].sort()).toEqual(['analyticsBookingCohorts', 'analyticsDaily', 'analyticsDedupe'])
  })

  it('normalizes fulfillment counters without inventing historical outcomes', async () =>
  {
    memory.records('analyticsDaily').set('2026-10-13', { bookingRequested: 3, bookingConfirmed: 2, cohortConfirmed: 2 })
    const summary = await readAnalyticsSummary(7, at)
    expect(summary.totals).toMatchObject({ bookingCompleted: 0, bookingCancelled: 0, bookingDeclined: 0, bookingConfirmed: 2 })
    expect(normalizeAnalyticsDay('2026-10-13', { bookingCompleted: Infinity, bookingCancelled: -1, bookingDeclined: 2.8 })).toMatchObject({ bookingCompleted: 0, bookingCancelled: 0, bookingDeclined: 2 })
    vi.stubEnv('ANALYTICS_HASH_SECRET', '')
    await recordMetric('booking_completed', 'artist-private', 'not-recorded', at)
    expect(memory.records('analyticsDedupe').size).toBe(0)
  })

  it('does not use a default public hash secret and reads a bounded number of aggregate documents', async () => {
    vi.stubEnv('ANALYTICS_HASH_SECRET', '')
    expect(await reportBrowserMetric('visitor', metric(), undefined, at)).toEqual({ accepted: false })
    await recordMetric('registration', 'user', 'user', at)
    expect(memory.collections.size).toBe(0)
    const summary = await readAnalyticsSummary(30, at)
    expect(summary.configured).toBe(false); expect(summary.days).toHaveLength(30); expect(memory.state.lookups).toBe(30)
    await expect(readAnalyticsSummary(365, at)).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR })
  })
})

describe('analytics role boundary', () => {
  it('allows trusted anonymous page views, requires bound login for contacts, and blocks forged metrics', async () => {
    expect(await main({ action: 'report', payload: metric() }, {})).toEqual({ accepted: true })
    await expect(main({ action: 'report', payload: { ...metric('contact-event-0001'), type: 'contact_click' } }, {})).rejects.toMatchObject({ code: ErrorCode.AUTH_REQUIRED })
    await expect(main({ action: 'report', payload: { ...metric(), type: 'booking_confirmed' } }, {})).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR })
    for (const type of ['booking_completed', 'booking_cancelled', 'booking_declined'])
    {
      await expect(main({ action: 'report', payload: { ...metric(), type } }, {})).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR })
    }
    memory.state.user = { id: 'consumer', role: UserRole.CONSUMER, phoneBoundAt: '2026-10-13' }
    expect(await main({ action: 'report', payload: { ...metric('contact-event-0002'), type: 'contact_click' } }, {})).toEqual({ accepted: true })
    memory.state.disabled = true
    await expect(main({ action: 'report', payload: metric('disabled-event-01') }, {})).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED })
  })
  it('restricts summaries to phone-verified admins and excludes administrative traffic', async () => {
    await expect(main({ action: 'summary', payload: {} }, {})).rejects.toMatchObject({ code: ErrorCode.AUTH_REQUIRED })
    memory.state.user = { id: 'consumer', role: UserRole.CONSUMER, phoneBoundAt: '2026-10-13' }
    await expect(main({ action: 'summary', payload: {} }, {})).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED })
    memory.state.user = { id: 'admin', role: UserRole.ADMIN }
    await expect(main({ action: 'summary', payload: {} }, {})).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED })
    memory.state.user.phoneBoundAt = '2026-10-13'
    expect(await main({ action: 'summary', payload: { days: 7 } }, {})).toMatchObject({ timezone: 'Asia/Shanghai', configured: true })
    expect(await main({ action: 'report', payload: metric() }, {})).toEqual({ accepted: false })
  })
  it('accepts verified email accounts without a phone and never stores their address', async () => {
    memory.state.user = { id: 'email-consumer', role: UserRole.CONSUMER, emailBoundAt: '2026-10-13' }
    expect(await main({ action: 'report', payload: { ...metric('email-contact-01'), type: 'contact_click' } }, {})).toEqual({ accepted: true })
    memory.state.user = { id: 'email-admin', role: UserRole.ADMIN, emailBoundAt: '2026-10-13' }
    expect(await main({ action: 'summary', payload: { days: 7 } }, {})).toMatchObject({ configured: true })
    expect(JSON.stringify([...memory.collections])).not.toContain('@')
  })
})

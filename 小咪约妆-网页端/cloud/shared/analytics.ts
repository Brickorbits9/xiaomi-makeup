import { createHmac } from 'node:crypto'
import { ErrorCode } from '@makeup-tool/contracts'
import type { AnalyticsDay, AnalyticsSource, AnalyticsSourceCount, AnalyticsSummary } from '../../packages/contracts/src/analytics'
import { AppError, db, type TransactionRef } from './runtime'

export const analyticsSources: AnalyticsSource[] = ['direct', 'wechat', 'xiaohongshu', 'douyin', 'campus', 'other']
export const analyticsPages = new Set([
  'pages/home/index', 'pages/works/index', 'pages/publish/index', 'pages/profile/index', 'pages/works/detail',
  'pages/artist/index', 'pages/publisher/apply', 'pages/publisher/editor', 'pages/feedback/index', 'pages/legal/index',
  'pages/match/index', 'pages/style/index', 'pages/booking/create', 'pages/booking/index', 'pages/workspace/index',
  'pages/workspace/calendar', 'pages/workspace/clients', 'pages/account/login', 'pages/account/phone', 'pages/campaign/index',
])
const countKeys = ['pageViews', 'visitors', 'activeUsers', 'registrations', 'contactClicks', 'bookingRequested', 'bookingConfirmed', 'bookingCompleted', 'bookingCancelled', 'bookingDeclined', 'cohortConfirmed'] as const
type MetricType = 'registration' | 'booking_requested' | 'booking_confirmed' | 'booking_completed' | 'booking_cancelled' | 'booking_declined'
export interface BrowserMetric { type: 'page_view' | 'contact_click'; eventId: string; page: string; source: AnalyticsSource }
export function analyticsConfigured(): boolean { return (process.env.ANALYTICS_HASH_SECRET || '').trim().length >= 32 }
function key(...values: string[]): string { return createHmac('sha256', process.env.ANALYTICS_HASH_SECRET!).update(JSON.stringify(values)).digest('hex') }
export function analyticsDay(at = new Date()): string { return new Date(at.getTime() + 8 * 3600_000).toISOString().slice(0, 10) }
export function emptySourceCounts(): Record<AnalyticsSource, AnalyticsSourceCount> {
  return Object.fromEntries(analyticsSources.map((source) => [source, { pageViews: 0, visitors: 0, contactClicks: 0 }])) as Record<AnalyticsSource, AnalyticsSourceCount>
}
export function emptyAnalyticsDay(day: string): AnalyticsDay { return { day, pageViews: 0, visitors: 0, activeUsers: 0, registrations: 0, contactClicks: 0, bookingRequested: 0, bookingConfirmed: 0, bookingCompleted: 0, bookingCancelled: 0, bookingDeclined: 0, cohortConfirmed: 0, sources: emptySourceCounts() } }
function safeCount(value: unknown): number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0 }
export function normalizeAnalyticsDay(day: string, raw: unknown): AnalyticsDay {
  const result = emptyAnalyticsDay(day)
  if (!raw || typeof raw !== 'object') return result
  const item = raw as Record<string, unknown>
  for (const name of countKeys) result[name] = safeCount(item[name])
  const sources = item.sources as Record<string, Record<string, unknown>> | undefined
  for (const source of analyticsSources) for (const name of ['pageViews', 'visitors', 'contactClicks'] as const) result.sources[source][name] = safeCount(sources?.[source]?.[name])
  return result
}
async function maybeRecord(transaction: TransactionRef, collection: string, id: string): Promise<Record<string, unknown> | undefined> {
  try { return (await transaction.collection(collection).doc(id).get()).data as Record<string, unknown> | undefined }
  catch (error) { if (error instanceof Error && /document.*(?:not exist|not found)|记录不存在/i.test(error.message)) return undefined; throw error }
}
async function daily(transaction: TransactionRef, day: string) { return normalizeAnalyticsDay(day, await maybeRecord(transaction, 'analyticsDaily', day)) }
function putDay(transaction: TransactionRef, item: AnalyticsDay) { return transaction.collection('analyticsDaily').doc(item.day).set({ data: item as unknown as Record<string, unknown> }) }

/** Accept an explicit allowlist only. Query strings, contacts, photos and preference text never reach storage. */
export function parseBrowserMetric(payload: Record<string, unknown>): BrowserMetric {
  if (payload.type !== 'page_view' && payload.type !== 'contact_click') throw new AppError(ErrorCode.VALIDATION_ERROR, '统计事件类型不正确')
  if (typeof payload.eventId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(payload.eventId)) throw new AppError(ErrorCode.VALIDATION_ERROR, '统计事件编号不正确')
  if (typeof payload.page !== 'string' || !analyticsPages.has(payload.page)) throw new AppError(ErrorCode.VALIDATION_ERROR, '统计页面不正确')
  if (Object.keys(payload).some((name) => !['type', 'eventId', 'page', 'source'].includes(name))) throw new AppError(ErrorCode.VALIDATION_ERROR, '统计请求包含不支持的内容')
  const source = analyticsSources.includes(payload.source as AnalyticsSource) ? payload.source as AnalyticsSource : 'other'
  return { type: payload.type, eventId: payload.eventId, page: payload.page, source }
}
function eventLimit(name: string, fallback: number, maximum: number): number {
  const value = Number(process.env[name]); return Number.isInteger(value) && value > 0 ? Math.min(value, maximum) : fallback
}

/** A platform-verified anonymous UID is allowed. A client-supplied visitor ID is never accepted. */
export async function reportBrowserMetric(subject: string, metric: BrowserMetric, activeUserId?: string, at = new Date()): Promise<{ accepted: boolean }> {
  if (!analyticsConfigured()) return { accepted: false }
  const day = analyticsDay(at), minute = Math.floor(at.getTime() / 60_000).toString()
  const visitorId = `visitor-${day}-${key(day, subject)}`
  const eventId = `browser-${day}-${key(day, subject, metric.eventId)}`
  return db.runTransaction(async (transaction) => {
    if (await maybeRecord(transaction, 'analyticsDedupe', eventId)) return { accepted: false }
    const rateId = `visitor-${minute}-${key(day, subject)}`, globalRateId = `global-${minute}`
    const rate = safeCount((await maybeRecord(transaction, 'analyticsRateLimits', rateId))?.count)
    const globalRate = safeCount((await maybeRecord(transaction, 'analyticsRateLimits', globalRateId))?.count)
    const reportCountId = `daily-${day}`
    const reportCount = safeCount((await maybeRecord(transaction, 'analyticsRateLimits', reportCountId))?.count)
    if (rate >= eventLimit('ANALYTICS_VISITOR_MINUTE_LIMIT', 30, 120) || globalRate >= eventLimit('ANALYTICS_GLOBAL_MINUTE_LIMIT', 3000, 10000) || reportCount >= eventLimit('ANALYTICS_GLOBAL_DAILY_LIMIT', 30000, 300000)) throw new AppError(ErrorCode.PERMISSION_DENIED, '统计上报过于频繁')
    const aggregate = await daily(transaction, day)
    const visitor = await maybeRecord(transaction, 'analyticsVisitors', visitorId)
    const sourceSeen = Array.isArray(visitor?.sources) ? visitor.sources.filter((item): item is AnalyticsSource => analyticsSources.includes(item as AnalyticsSource)) : []
    if (metric.type === 'page_view') {
      aggregate.pageViews++; aggregate.sources[metric.source].pageViews++
      if (!visitor) aggregate.visitors++
      if (!sourceSeen.includes(metric.source)) { aggregate.sources[metric.source].visitors++; sourceSeen.push(metric.source) }
      await transaction.collection('analyticsVisitors').doc(visitorId).set({ data: { day, sources: sourceSeen } })
    } else { aggregate.contactClicks++; aggregate.sources[metric.source].contactClicks++ }
    if (activeUserId) {
      const activeId = `active-${day}-${key(day, activeUserId)}`
      if (!await maybeRecord(transaction, 'analyticsVisitors', activeId)) {
        aggregate.activeUsers++
        await transaction.collection('analyticsVisitors').doc(activeId).set({ data: { day, active: true } })
      }
    }
    await putDay(transaction, aggregate)
    await transaction.collection('analyticsDedupe').doc(eventId).set({ data: { day, type: metric.type } })
    for (const [id, count] of [[rateId, rate], [globalRateId, globalRate], [reportCountId, reportCount]] as const) await transaction.collection('analyticsRateLimits').doc(id).set({ data: { day, count: count + 1 } })
    return { accepted: true }
  })
}

/** Business hooks run after the business transaction commits. Failures must not undo a booking or login. */
export async function recordMetric(type: MetricType, actorId: string, stableId: string, at = new Date()): Promise<void> {
  if (!analyticsConfigured()) return
  try {
    if (!actorId || !stableId || !['registration', 'booking_requested', 'booking_confirmed', 'booking_completed', 'booking_cancelled', 'booking_declined'].includes(type)) throw new Error('invalid server metric')
    const day = analyticsDay(at), eventId = `server-${key(type, stableId)}`, cohortId = key('booking-cohort', stableId)
    await db.runTransaction(async (transaction) => {
      if (await maybeRecord(transaction, 'analyticsDedupe', eventId)) return
      const aggregate = await daily(transaction, day)
      if (type === 'registration') aggregate.registrations++
      if (type === 'booking_completed') aggregate.bookingCompleted++
      if (type === 'booking_cancelled') aggregate.bookingCancelled++
      if (type === 'booking_declined') aggregate.bookingDeclined++
      if (type === 'booking_requested') {
        aggregate.bookingRequested++
        await transaction.collection('analyticsBookingCohorts').doc(cohortId).set({ data: { day, confirmed: false } })
      }
      if (type === 'booking_confirmed') {
        aggregate.bookingConfirmed++
        const cohort = await maybeRecord(transaction, 'analyticsBookingCohorts', cohortId)
        if (cohort && !cohort.confirmed && typeof cohort.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cohort.day)) {
          const original = cohort.day === day ? aggregate : await daily(transaction, cohort.day)
          original.cohortConfirmed++
          if (original !== aggregate) await putDay(transaction, original)
          await transaction.collection('analyticsBookingCohorts').doc(cohortId).set({ data: { day: cohort.day, confirmed: true } })
        }
      }
      await putDay(transaction, aggregate)
      await transaction.collection('analyticsDedupe').doc(eventId).set({ data: { day, type } })
    })
  } catch {
    // Keep diagnostics useful without leaking account IDs, phone numbers or booking content.
    console.warn(JSON.stringify({ level: 'warn', code: 'ANALYTICS_WRITE_FAILED', metric: type }))
  }
}

export async function readAnalyticsSummary(windowDays: number, at = new Date()): Promise<AnalyticsSummary> {
  if (![7, 30].includes(windowDays)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请选择最近 7 天或 30 天')
  const dates = Array.from({ length: windowDays }, (_, offset) => analyticsDay(new Date(at.getTime() - (windowDays - offset - 1) * 86400_000)))
  // Exactly 7 or 30 indexed document lookups; never scan business or visitor collections.
  const days = await Promise.all(dates.map((day) => daily(db, day)))
  const totals = Object.fromEntries(countKeys.map((name) => [name, days.reduce((sum, item) => sum + item[name], 0)])) as AnalyticsSummary['totals']
  const sources = emptySourceCounts()
  for (const item of days) for (const source of analyticsSources) for (const name of ['pageViews', 'visitors', 'contactClicks'] as const) sources[source][name] += item.sources[source][name]
  return { configured: analyticsConfigured(), mode: 'cloud', timezone: 'Asia/Shanghai', generatedAt: at.toISOString(), days, totals, sources, bookingConfirmationRate: totals.bookingRequested ? Math.min(1, totals.cohortConfirmed / totals.bookingRequested) : null }
}

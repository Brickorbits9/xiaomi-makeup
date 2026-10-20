/** Aggregate operating metrics. No raw visitor identity or event content is returned. */
export type AnalyticsSource = 'direct' | 'wechat' | 'xiaohongshu' | 'douyin' | 'campus' | 'other'
export interface AnalyticsSourceCount { pageViews: number; visitors: number; contactClicks: number }
export interface AnalyticsDay {
  day: string
  pageViews: number
  visitors: number
  activeUsers: number
  registrations: number
  contactClicks: number
  bookingRequested: number
  bookingConfirmed: number
  bookingCompleted: number
  bookingCancelled: number
  bookingDeclined: number
  cohortConfirmed: number
  sources: Record<AnalyticsSource, AnalyticsSourceCount>
}
export interface AnalyticsSummary {
  configured: boolean
  mode: 'cloud' | 'demo'
  timezone: 'Asia/Shanghai'
  generatedAt: string
  days: AnalyticsDay[]
  totals: Omit<AnalyticsDay, 'day' | 'sources'>
  sources: Record<AnalyticsSource, AnalyticsSourceCount>
  /** Confirmed applications originating in this window / applications in this window. */
  bookingConfirmationRate: number | null
}

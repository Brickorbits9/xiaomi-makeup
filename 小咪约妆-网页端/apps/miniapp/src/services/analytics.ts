import type { AnalyticsSource, AnalyticsSummary } from '../../../../packages/contracts/src/analytics'
import { callCloud, runtimeConfig } from './api'

const sourceNames: AnalyticsSource[] = ['direct', 'wechat', 'xiaohongshu', 'douyin', 'campus', 'other']
const publicPages = new Set([
  'pages/home/index', 'pages/works/index', 'pages/publish/index', 'pages/profile/index', 'pages/works/detail',
  'pages/artist/index', 'pages/publisher/apply', 'pages/publisher/editor', 'pages/feedback/index', 'pages/legal/index',
  'pages/match/index', 'pages/style/index', 'pages/booking/create', 'pages/booking/index', 'pages/workspace/index',
  'pages/workspace/calendar', 'pages/workspace/clients', 'pages/account/login', 'pages/account/phone', 'pages/campaign/index',
])
let source: AnalyticsSource = 'direct'
let stopListening: (() => void) | undefined
let lastPage = '', lastAt = 0

/** Retain only known campaign labels. Neither the URL nor its other parameters are collected. */
export function analyticsSource(search: string, referrer = ''): AnalyticsSource {
  const value = new URLSearchParams(search.replace(/^\?/, '')).get('source') || new URLSearchParams(search.replace(/^\?/, '')).get('utm_source')
  if (value) return sourceNames.includes(value as AnalyticsSource) ? value as AnalyticsSource : 'other'
  if (!referrer) return 'direct'
  try {
    const host = new URL(referrer).hostname.toLowerCase()
    if (host === 'weixin.qq.com' || host.endsWith('.weixin.qq.com') || host === 'mp.weixin.qq.com') return 'wechat'
    if (host === 'xiaohongshu.com' || host.endsWith('.xiaohongshu.com')) return 'xiaohongshu'
    if (host === 'douyin.com' || host.endsWith('.douyin.com')) return 'douyin'
  } catch { /* Referrer is deliberately discarded. */ }
  return 'other'
}
export function analyticsPage(value: string): string | undefined {
  const path = value.replace(/^#?\//, '').split('?')[0] || ''
  return publicPages.has(path) ? path : undefined
}
function currentPage(): string | undefined {
  if (typeof window === 'undefined') return undefined
  const page = analyticsPage(window.location.hash || window.location.pathname)
  if (page) return page
  return getCurrentPages().at(-1)?.route ? analyticsPage(getCurrentPages().at(-1)!.route!) : undefined
}
function eventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') return Array.from(crypto.getRandomValues(new Uint8Array(16))).map((item) => item.toString(16).padStart(2, '0')).join('')
  return `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(16, '0')}`
}
function send(type: 'page_view' | 'contact_click', page: string): void {
  if (!runtimeConfig.isCloud) return
  // Statistics never interrupt browsing, clipboard, login or booking workflows.
  void callCloud('analytics', 'report', { type, eventId: eventId(), page, source }).catch(() => {})
}
export function trackPageView(force = false): void {
  const page = currentPage(), now = Date.now()
  if (!page || (!force && page === lastPage && now - lastAt < 1500)) return
  lastPage = page; lastAt = now
  send('page_view', page)
}
export function trackContactClick(): void { const page = currentPage(); if (page) send('contact_click', page) }
export function startWebAnalytics(): () => void {
  if (!runtimeConfig.isCloud || typeof window === 'undefined') return () => {}
  if (stopListening) return stopListening
  const query = window.location.search || window.location.hash.split('?')[1] || ''
  source = analyticsSource(query, document.referrer)
  let timer: ReturnType<typeof setTimeout> | undefined
  const changed = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => trackPageView(), 180) }
  window.addEventListener('hashchange', changed)
  window.addEventListener('popstate', changed)
  changed()
  stopListening = () => { if (timer) clearTimeout(timer); window.removeEventListener('hashchange', changed); window.removeEventListener('popstate', changed); stopListening = undefined }
  return stopListening
}
export function getAnalyticsSummary(days: 7 | 30): Promise<AnalyticsSummary> {
  if (!runtimeConfig.isCloud) return Promise.reject(new Error(runtimeConfig.isDemo ? '演示数据不计入线上统计，请连接正式云环境。' : '请使用已配置的 CloudBase 统计服务。'))
  return callCloud<AnalyticsSummary>('analytics', 'summary', { days }, { fresh: true })
}

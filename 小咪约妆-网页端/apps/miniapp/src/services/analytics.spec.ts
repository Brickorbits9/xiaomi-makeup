import { beforeEach, describe, expect, it, vi } from 'vitest'
const cloud = vi.hoisted(() => ({ call: vi.fn().mockResolvedValue({ accepted: true }) }))
vi.mock('./api', () => ({ callCloud: cloud.call, runtimeConfig: { isCloud: true, isDemo: false } }))
import { analyticsPage, analyticsSource, startWebAnalytics, trackContactClick } from './analytics'

beforeEach(() => { cloud.call.mockClear(); vi.stubGlobal('getCurrentPages', () => []) })
describe('minimal browser analytics payload', () => {
  it('allowlists source labels without retaining referrer paths or sensitive query fields', () => {
    expect(analyticsSource('?source=campus&phone=13800000001')).toBe('campus')
    expect(analyticsSource('?utm_source=xiaohongshu&token=private')).toBe('xiaohongshu')
    expect(analyticsSource('?source=13800000001')).toBe('other')
    expect(analyticsSource('', 'https://mp.weixin.qq.com/private?phone=13800000001')).toBe('wechat')
    expect(analyticsSource('', 'https://evil-weixin.qq.com/private')).toBe('other')
    expect(analyticsSource('', '')).toBe('direct')
  })
  it('strips detail IDs and URL queries, ignores private administration routes', () => {
    expect(analyticsPage('#/pages/works/detail?id=private-booking&phone=13800000001')).toBe('pages/works/detail')
    expect(analyticsPage('/pages/admin/index')).toBeUndefined()
    expect(analyticsPage('/pages/admin/operations')).toBeUndefined()
    expect(analyticsPage('/unknown')).toBeUndefined()
  })
  it('reports contact intent without the contact value or original URL', () => {
    vi.stubGlobal('window', { location: { hash: '#/pages/artist/index?id=secret', pathname: '/', search: '' } })
    trackContactClick()
    expect(cloud.call).toHaveBeenCalledWith('analytics', 'report', { type: 'contact_click', eventId: expect.any(String), page: 'pages/artist/index', source: 'direct' })
    expect(JSON.stringify(cloud.call.mock.calls)).not.toContain('secret')
    vi.unstubAllGlobals()
  })
  it('does not require a browser in non-H5 contexts', () => {
    vi.stubGlobal('window', undefined)
    expect(startWebAnalytics()).toBeTypeOf('function')
    vi.unstubAllGlobals()
  })
})

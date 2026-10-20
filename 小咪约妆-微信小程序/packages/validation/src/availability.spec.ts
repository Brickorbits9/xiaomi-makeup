import { describe, expect, it } from 'vitest'
import type { ArtistProfile, MakeupDemand, PublicAvailabilitySnapshot, ServiceItem } from '@makeup-tool/contracts'
import { demoArtists, demoConfig } from '../../../apps/miniapp/src/data/seed'
import { buildMakeupSchedule, isEffectiveBookingBlock, normalizePublicAvailabilityQuery, publicBusyIntervals, rankMakeupScheduleCandidates } from './availability'
import { toBookingInstant } from './booking'

const at = Date.parse('2026-10-19T12:00:00+08:00')
const date = '2026-10-20'
const time = (value: string) => toBookingInstant(date, value)
const demand = (changes: Partial<MakeupDemand> = {}): MakeupDemand => ({ areaId: 'sysu-zhuhai', scene: '日常', style: '', date, finishTime: '10:00', people: 1, notes: '', ...changes })
const options = { windowStartTime: '06:00', bufferMinutes: 15 }
const artist = (id: string, service: Partial<ServiceItem> = {}): ArtistProfile => ({ ...demoArtists[0]!, id, gender: 'female', serviceGenderScope: 'all', services: [{ id: 'daily', name: '日常妆', description: '日常服务', referencePrice: 100, priceUnit: '人', durationMinutes: 60, maxPeople: 12, ...service }] })
const catalog = (artists: ArtistProfile[]) => ({ config: demoConfig, artists, works: [] })
const snapshot = (artists: ArtistProfile[], busy: Array<{ startAt: string; endAt: string }> = []): PublicAvailabilitySnapshot => ({ date, checkedAt: new Date(at).toISOString(), artists: artists.map(item => ({ artistId: item.id, checked: true, busy })) })
const plan = (artists: ArtistProfile[], changes: Partial<MakeupDemand> = {}, busy: Array<{ startAt: string; endAt: string }> = []) => buildMakeupSchedule(demand(changes), catalog(artists), snapshot(artists, busy), options, 'female', at)

describe('公开档期查询与脱敏', () =>
{
  it('只接受1至12个候选和真实的180天内业务日期', () =>
  {
    expect(normalizePublicAvailabilityQuery({ artistIds: ['a', 'a'], date }, at)).toEqual({ artistIds: ['a'], date })
    for (const input of [{ artistIds: [], date }, { artistIds: Array(13).fill('a'), date }, { artistIds: ['a'], date: '2026-02-31' }, { artistIds: ['a'], date: '2026-10-18' }, { artistIds: ['a'], date: '2027-12-01' }]) expect(() => normalizePublicAvailabilityQuery(input, at)).toThrow()
  })
  it('裁剪跨日区间、合并交叠，只输出忙闲起止', () =>
  {
    const result = publicBusyIntervals([{ startAt: '2026-10-19T23:00:00+08:00', endAt: time('08:00'), name: '私密姓名' } as never, { startAt: time('07:00'), endAt: time('09:00') }, { startAt: '2026-10-22T07:00:00+08:00', endAt: '2026-10-22T08:00:00+08:00' }], date)
    expect(result).toEqual([{ startAt: time('00:00'), endAt: time('09:00') }])
    expect(JSON.stringify(result)).not.toContain('私密')
    expect(() => publicBusyIntervals([{ startAt: 'invalid', endAt: time('09:00') }], date)).toThrow('不完整')
  })
})

describe('真实候选与时段的轻量草案', () =>
{
  it('调度候选可覆盖第6至12位，不受普通推荐前5位限制', () =>
  {
    const artists = Array.from({ length: 13 }, (_, index) => artist(`artist-${String(index).padStart(2, '0')}`, { maxPeople: 1, durationMinutes: 45 }))
    const candidates = rankMakeupScheduleCandidates(demand({ people: 12 }), catalog(artists), 'female')
    expect(candidates).toHaveLength(12)
    const scheduleArtists = artists.filter(item => candidates.some(candidate => candidate.artistId === item.id))
    for (const people of [6, 12])
    {
      const selected = scheduleArtists.slice(0, people)
      const result = plan(selected, { people, finishTime: '07:00' })
      expect(result.status).toBe('draft')
      expect(result.assignments).toHaveLength(people)
      expect(new Set(result.assignments.map(item => item.artistId)).size).toBe(people)
    }
  })
  it('低价服务过慢时尝试预算内快项，每位化妆师只采用一种服务', () =>
  {
    const person = artist('a')
    person.services = [{ ...person.services[0]!, id: 'slow', name: '日常慢项', referencePrice: 100, durationMinutes: 120 }, { ...person.services[0]!, id: 'fast', name: '日常快项', referencePrice: 150, durationMinutes: 45 }]
    const result = plan([person], { budgetPerPerson: 200, finishTime: '07:00' })
    expect(result.status).toBe('draft')
    expect(result.assignments[0]?.serviceId).toBe('fast')
    expect(plan([person], { budgetPerPerson: 120, finishTime: '07:00' }).status).toBe('no_solution')
    const group = plan([person], { people: 3, budgetPerPerson: 200, finishTime: '10:00' })
    expect(group.status).toBe('draft')
    expect(new Set(group.assignments.map(item => item.serviceId))).toEqual(new Set(['fast']))
  })
  it('只用明确标识的虚构演示参数演示单人和多人，不补全真实资料', () =>
  {
    const demo = demoArtists.find(item => item.id === 'artist-peach')!
    expect(demo.isDemo).toBe(true)
    expect(demo.services.find(item => item.id === 'peach-daily')?.description).toContain('演示参数')
    const result = plan([demo], { people: 3 })
    expect(result.status).toBe('draft')
    expect(result.assignments.reduce((sum, item) => sum + item.people, 0)).toBe(3)
    const actual = { ...artist('actual'), isDemo: false }
    delete actual.services[0]!.durationMinutes
    expect(plan([actual]).status).toBe('needs_information')
  })
  it('避开已登记占用，预留周转，真实时长向上对齐预约刻度', () =>
  {
    const result = plan([artist('a', { durationMinutes: 50 })], {}, [{ startAt: time('06:00'), endAt: time('07:00') }])
    expect(result.status).toBe('draft')
    expect(result.assignments).toEqual([{ artistId: 'a', serviceId: 'daily', people: 1, startAt: time('07:15'), endAt: time('08:15'), durationMinutes: 50, slotMinutes: 60 }])
    expect(result.assumptions.join()).toContain('不锁定档期')
  })
  it('按各化妆师串行、多位化妆师并行覆盖团体，不超人数声明', () =>
  {
    const result = plan([artist('a', { maxPeople: 2 }), artist('b', { maxPeople: 1 })], { people: 3 })
    expect(result.status).toBe('draft')
    expect(result.assignments.map(item => [item.artistId, item.people, item.startAt, item.endAt])).toEqual([['a', 2, time('06:00'), time('08:15')], ['b', 1, time('06:00'), time('07:00')]])
    expect(result.unassignedPeople).toBe(0)
  })
  it('同一化妆师可使用多个分开的真实空档，不将中间占用打包预约', () =>
  {
    const result = plan([artist('a', { maxPeople: 2 })], { people: 2 }, [{ startAt: time('07:15'), endAt: time('08:00') }])
    expect(result.status).toBe('draft')
    expect(result.assignments.map(item => [item.people, item.startAt, item.endAt])).toEqual([[1, time('06:00'), time('07:00')], [1, time('08:15'), time('09:15')]])
  })
  it('时长未知、未查询、过期快照、身份或日期缺失均不会生成预约时间', () =>
  {
    const missing = artist('a')
    delete missing.services[0]!.durationMinutes
    expect(plan([missing]).status).toBe('needs_information')
    const artists = [artist('a')]
    const snap = snapshot(artists)
    for (const changed of [undefined, { ...snap, checkedAt: new Date(at - 6 * 60_000).toISOString() }, { ...snap, artists: [{ artistId: 'a', checked: false, busy: [] }] }, { ...snap, artists: [{ artistId: 'a', checked: true, busy: [{ startAt: 'bad', endAt: time('10:00') }] }] }])
    {
      const result = buildMakeupSchedule(demand(), catalog(artists), changed, options, 'female', at)
      expect(result.status).toBe('needs_information')
      expect(result.assignments).toEqual([])
    }
    expect(buildMakeupSchedule(demand(), catalog(artists), snap, options, undefined, at).status).toBe('needs_information')
    expect(plan(artists, { finishTime: undefined } as never).status).toBe('needs_information')
    expect(plan(artists, { people: 13 }).status).toBe('needs_information')
  })
  it('缺少团体人数声明仅安排1人，完整无解不给部分可提交方案', () =>
  {
    const single = artist('a')
    delete single.services[0]!.maxPeople
    expect(plan([single], { people: 2 }).status).toBe('no_solution')
    const result = plan([artist('a')], { people: 2, finishTime: '07:00' })
    expect(result.status).toBe('no_solution')
    expect(result.unassignedPeople).toBe(1)
    expect(result.assignments).toEqual([])
  })
  it('排除错误地区、超预算、接约范围和上门明确拒绝的供给', () =>
  {
    for (const supplied of [{ ...artist('a'), areaIds: ['other'] }, { ...artist('a'), gender: 'male' as const, serviceGenderScope: 'same_gender' as const }, artist('a', { supportsOnSite: false })]) expect(plan([supplied], { onSite: true }).status).toBe('no_solution')
    expect(plan([artist('a')], { budgetPerPerson: 90 }).status).toBe('no_solution')
  })
  it('预约段最多8小时，当天的时间只使用尚未开始的刻度', () =>
  {
    const artists = [artist('a', { durationMinutes: 120 })]
    const result = plan(artists, { people: 4, finishTime: '18:00' })
    expect(result.status).toBe('draft')
    expect(result.assignments.every(item => Date.parse(item.endAt) - Date.parse(item.startAt) <= 8 * 3600_000)).toBe(true)
    const current = Date.parse('2026-10-20T06:07:00+08:00')
    const today = buildMakeupSchedule(demand(), catalog(artists), { ...snapshot(artists), checkedAt: new Date(current).toISOString() }, options, 'female', current)
    expect(today.assignments[0]?.startAt).toBe(time('06:15'))
  })
})

describe('公开只读预约有效期', () =>
{
  it('截止前仍占用，到达截止即不占用；旧记录按24小时和开工时间较早者', () =>
  {
    const booking = { status: 'REQUESTED', startAt: time('10:00'), createdAt: new Date(at - 3600_000).toISOString() }
    expect(isEffectiveBookingBlock({ ...booking, expiresAt: new Date(at + 1).toISOString() }, at)).toBe(true)
    expect(isEffectiveBookingBlock({ ...booking, expiresAt: new Date(at).toISOString() }, at)).toBe(false)
    expect(isEffectiveBookingBlock({ ...booking, createdAt: new Date(at - 86400_000).toISOString() }, at)).toBe(false)
    expect(isEffectiveBookingBlock({ ...booking, createdAt: new Date(at - 86400_000 + 1).toISOString() }, at)).toBe(true)
    expect(isEffectiveBookingBlock({ ...booking, startAt: new Date(at).toISOString() }, at)).toBe(false)
    expect(isEffectiveBookingBlock({ ...booking, status: 'CONFIRMED', expiresAt: new Date(at - 1).toISOString() }, at)).toBe(true)
    expect(isEffectiveBookingBlock({ ...booking, status: 'CANCELLED' }, at)).toBe(false)
    expect(isEffectiveBookingBlock({ ...booking, createdAt: '' }, at)).toBe(true)
  })
})

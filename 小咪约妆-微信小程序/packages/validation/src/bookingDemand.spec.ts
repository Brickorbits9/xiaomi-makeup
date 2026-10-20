import { describe, expect, it } from 'vitest'
import type { MakeupDemand } from '@makeup-tool/contracts'
import { normalizeBookingInput, toBookingInstant } from './booking'
import { assertBookingDemandContext } from './bookingDemand'

const at = Date.parse('2026-10-19T00:00:00+08:00')
const demand: MakeupDemand =
{
  areaId: 'sysu-zhuhai',
  scene: '毕业照',
  style: '日常妆',
  people: 2,
  date: '2026-10-20',
  finishTime: '11:00',
  budgetPerPerson: 200,
  needsHair: true,
  onSite: false,
  notes: '自然妆面',
}
const form =
{
  artistId: 'artist-a',
  serviceId: 'service-a',
  consumerName: '测试预约',
  people: 2,
  startAt: toBookingInstant('2026-10-20', '09:00'),
  endAt: toBookingInstant('2026-10-20', '11:00'),
  location: '校内化妆间',
  notes: '',
  contactConfirmed: true,
  archiveConsent: false,
}

describe('已核对预约需求快照', () =>
{
  it('保留业务需求字段，丢弃身份、收费和任意扩展字段，兼容旧预约', () =>
  {
    const result = normalizeBookingInput({ ...form, demandSnapshot: { ...demand, contactPhone: 'forged', feeRule: 'forged', peopleVerified: true } }, at)
    expect(result.demandSnapshot).toEqual(demand)
    expect(normalizeBookingInput(form, at)).not.toHaveProperty('demandSnapshot')
  })

  it.each([
    { ...demand, people: 3 },
    { ...demand, date: '2026-10-21' },
    { ...demand, finishTime: '10:45' },
    { ...demand, needsHair: 'true' },
    { ...demand, budgetPerPerson: Infinity },
    { ...demand, notes: '字'.repeat(501) },
    [],
  ])('拒绝与预约冲突或格式非法的快照', (snapshot) =>
  {
    expect(() => normalizeBookingInput({ ...form, demandSnapshot: snapshot }, at)).toThrow()
  })

  it('校验需求校区确实开放且在化妆师接约范围内', () =>
  {
    const config = { areas: [{ id: 'sysu-zhuhai', name: '中大', shortName: '中大', city: '珠海', enabled: true }], sceneTags: ['毕业照'], styleTags: ['日常妆'] }
    expect(() => assertBookingDemandContext(demand, ['sysu-zhuhai'], config)).not.toThrow()
    expect(() => assertBookingDemandContext(demand, ['other-area'], config)).toThrow('需求校区')
    expect(() => assertBookingDemandContext(demand, ['sysu-zhuhai'], { ...config, areas: [{ ...config.areas[0]!, enabled: false }] })).toThrow('需求校区')
  })
})

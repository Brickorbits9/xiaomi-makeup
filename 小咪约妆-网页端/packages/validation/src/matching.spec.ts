import { describe, expect, it } from 'vitest'
import { ReviewStatus, type MakeupDemand, type MatchFeedback, type ServiceItem } from '@makeup-tool/contracts'
import { demoArtists, demoConfig, demoWorks } from '../../../apps/miniapp/src/data/seed'
import { demandSignature, normalizeMakeupDemand, parseDemandLocally, rankMakeupCandidates, summarizeMatchFeedback } from './matching'
import { toDisplayArtist } from './index'

const catalog = { config: demoConfig, artists: demoArtists, works: demoWorks }
const demand = (change: Partial<MakeupDemand> = {}): MakeupDemand => ({ areaId: 'sysu-zhuhai', scene: '日常', style: '', people: 1, notes: '', ...change })
const feedback = (change: Partial<MatchFeedback> = {}): MatchFeedback => ({ id: 'f1', sessionId: 'session1', artistId: 'artist-peach', demandSignature: demandSignature(demand()), kind: 'suitable', createdAt: '2026-10-08T01:00:00.000Z', ...change })
const withService = (service: Partial<ServiceItem>) => ({ ...catalog, artists: [{ ...demoArtists[0]!, services: [{ ...demoArtists[0]!.services[0]!, ...service }] }] })

describe('需求提取和用户确认', () => {
  it.each([
    ['中大珠海毕业照，日常妆', '毕业照'],
    ['中大珠海舞台演出，想要日常妆', '舞台演出'],
    ['中大珠海写真拍摄，喜欢日常妆', '写真拍摄'],
    ['中大珠海日常约会，日常妆', '日常'],
  ])('具体场景与日常风格分别识别 %s', (text, scene) =>
  {
    const result = parseDemandLocally(text, demoConfig).demand
    expect(result.scene).toBe(scene)
    expect(result.style).toBe('日常妆')
  })

  it.each([['中山大学（珠海校区）', 'sysu-zhuhai'], ['中山大学珠海校区', 'sysu-zhuhai'], ['华南师范大学（广州大学城校区）', 'scnu-gz-university-town'], ['华南师范大学广州大学城校区', 'scnu-gz-university-town'], ['华南师范大学广州校区大学城校园', 'scnu-gz-university-town'], ['华师大学城', 'scnu-gz-university-town']])('识别校园名称 %s', (name, areaId) => {
    expect(parseDemandLocally(`${name}拍写真`, demoConfig).demand.areaId).toBe(areaId)
  })
  it.each(['中山大学（广州校区南校园）', '中山大学（广州校区北校园）', '中山大学（深圳校区）'])('暂不匹配未开放校园 %s', name => {
    expect(parseDemandLocally(`${name}拍写真`, demoConfig).demand.areaId).toBe('')
  })
  it('提取每人预算、人数、明确日期与否定服务要求', () => {
    const { demand: result } = parseDemandLocally('中大珠海三个人拍毕业照，每人预算300元，2026-10-20，09:30前完成，不需要发型，不用上门', demoConfig)
    expect(result).toMatchObject({ areaId: 'sysu-zhuhai', scene: '毕业照', people: 3, budgetPerPerson: 300, date: '2026-10-20', finishTime: '09:30', needsHair: false, onSite: false })
  })
  it('总预算与相对日期保留为待确认', () => {
    const result = parseDemandLocally('中大珠海三个人明天毕业照，总预算900元', demoConfig)
    expect(result.demand.budgetPerPerson).toBeUndefined()
    expect(result.demand.date).toBeUndefined()
    expect(result.questions.join()).toContain('每人预算')
  })
  it('完整提取复合中文人数，不截取最后一个数字', () => {
    expect(parseDemandLocally('中大珠海十三个人社团演出，每人预算300元', demoConfig).demand.people).toBe(13)
    expect(parseDemandLocally('中大珠海二十个人舞台演出', demoConfig).demand.people).toBe(20)
    expect(parseDemandLocally('中大珠海一百个人舞台演出', demoConfig).demand.people).toBe(100)
    expect(parseDemandLocally('中大珠海1000个人舞台演出', demoConfig).questions.join()).toContain('核对人数')
  })
  it('归一化排除未知地区、标签、不可能日期和模型额外字段', () => {
    const result = normalizeMakeupDemand({ areaId: 'unknown', scene: 'unknown', style: 'unknown', people: 999, budgetPerPerson: Infinity, date: '2026-02-31', finishTime: '25:90', needsHair: 'true', phone: 'fake' }, demoConfig)
    expect(result).toEqual({ areaId: '', scene: '', style: '', people: 100, notes: '' })
  })
})

describe('候选证据与报价边界', () => {
  it('未完成地区或场景确认不输出候选', () => {
    expect(rankMakeupCandidates(demand({ areaId: '' }), catalog)).toEqual([])
    expect(rankMakeupCandidates(demand({ scene: '' }), catalog)).toEqual([])
  })
  it('只匹配已审核未停用资料，并排除没有展示权的作品证据', () => {
    const result = rankMakeupCandidates(demand(), { ...catalog, artists: [{ ...demoArtists[0]!, status: ReviewStatus.PENDING }] })
    expect(result).toEqual([])
    const noRights = rankMakeupCandidates(demand(), { ...catalog, works: demoWorks.map((work) => ({ ...work, rightsConfirmed: false })) })
    expect(noRights[0]?.workId).toBeUndefined()
    expect(noRights[0]?.reasons.join()).not.toContain('场景作品')
  })
  it('明确不支持上门或人数超出上限时排除', () => {
    expect(rankMakeupCandidates(demand({ onSite: true }), withService({ supportsOnSite: false }))).toEqual([])
    expect(rankMakeupCandidates(demand({ people: 3 }), withService({ maxPeople: 2 }))).toEqual([])
  })
  it('明确场景服务超预算时不会换成其他场景的低价套餐', () => {
    const artist = { ...demoArtists[0]!, scenes: ['日常', '婚礼'], services: [
      { ...demoArtists[0]!.services[0]!, priceUnit: '人', referencePrice: 100 },
      { ...demoArtists[0]!.services[1]!, name: '婚礼跟妆', priceUnit: '人', referencePrice: 1000 },
    ] }
    expect(rankMakeupCandidates(demand({ scene: '婚礼', budgetPerPerson: 300 }), { ...catalog, artists: [artist] })).toEqual([])
  })
  it('未知场景适用性、团体价格、档期均以待确认展示', () => {
    const result = rankMakeupCandidates(demand({ scene: '毕业照', people: 3, budgetPerPerson: 300, finishTime: '09:00' }), catalog)[0]!
    expect(result.confirmations.join()).toContain('是否适用于毕业照')
    expect(result.confirmations.join()).toContain('团体每人价格')
    expect(result.confirmations.join()).toContain('09:00')
    expect(result.reasons.join()).not.toContain('预算内')
  })
  it('婚礼当天跟妆不能用低价试妆替代', () => {
    const wedding = demand({ areaId: 'sysu-zhuhai', scene: '婚礼', style: '新娘妆', budgetPerPerson: 700, notes: '婚礼当天跟妆' })
    expect(rankMakeupCandidates(wedding, catalog)).toEqual([])
    expect(rankMakeupCandidates({ ...wedding, budgetPerPerson: 1800 }, catalog)[0]?.serviceId).toBe('bridal-day')
    expect(rankMakeupCandidates({ ...wedding, notes: '' }, catalog)[0]?.confirmations.join()).toContain('试妆服务')
  })
  it('不含或另收费的发型不能表述为包含', () => {
    for (const description of ['不含发型', '发型另收费', '妆面，不提供盘发', '发型不包含', '发型需要加钱']) {
      const result = rankMakeupCandidates(demand({ needsHair: true }), withService({ description }))[0]!
      expect(result.reasons).not.toContain('服务说明包含发型')
      expect(result.confirmations.join()).toContain('发型是否包含')
    }
    expect(rankMakeupCandidates(demand({ needsHair: true }), withService({ description: '不含发型', inclusions: ['基础发型'] }))[0]?.reasons).not.toContain('服务说明包含发型')
    expect(rankMakeupCandidates(demand({ needsHair: true }), withService({ description: '妆面与基础发型' }))[0]?.reasons).toContain('服务说明包含发型')
  })
  it('费用待确认不会冒充免费或预算内', () => {
    const result = rankMakeupCandidates(demand({ budgetPerPerson: 10 }), withService({ referencePrice: 0 }))[0]!
    expect(result.reasons.join()).not.toContain('预算内')
    expect(result.confirmations.join()).toContain('费用尚未确认')
  })
  it('展示适配保留后端授权联系人且不把私有联系人带给页面', () => {
    const sanitized = { ...demoArtists[0]!, contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false }, publicContact: { wechatId: 'approved-contact' } }
    expect(toDisplayArtist(sanitized).publicContact).toEqual({ wechatId: 'approved-contact' })
    expect(toDisplayArtist({ ...sanitized, status: ReviewStatus.PENDING }).publicContact).toEqual({})
    expect(toDisplayArtist(demoArtists[0]!).contacts.wechatId).toBe('')
  })
})

describe('本设备反馈闭环', () => {
  it('同一轮反复标记只参考最近意见，联系意向不参与排序', () => {
    const base = rankMakeupCandidates(demand(), catalog)[0]!.score
    const rows = [feedback(), feedback({ id: 'f2', kind: 'not_suitable', reason: 'budget', createdAt: '2026-10-08T02:00:00.000Z' }), feedback({ id: 'f3', kind: 'contact_intent' })]
    expect(rankMakeupCandidates(demand(), catalog, rows)[0]!.score).toBe(base - 5)
    expect(summarizeMatchFeedback(rows)).toEqual({ sessions: 1, suitable: 0, unsuitable: 1, contactIntent: 1, reasons: { budget: 1 } })
  })
  it('排序只使用相似需求反馈且影响幅度受限', () => {
    const base = rankMakeupCandidates(demand(), catalog)[0]!.score
    const many = Array.from({ length: 50 }, (_, i) => feedback({ sessionId: `session${i}`, id: `f${i}` }))
    expect(rankMakeupCandidates(demand(), catalog, many)[0]!.score).toBe(base + 10)
    expect(rankMakeupCandidates(demand(), catalog, [feedback({ demandSignature: 'unrelated' })])[0]!.score).toBe(base)
  })
})

import type { AppConfig, DemandParseResult, MakeupDemand, MatchCandidate, MatchFeedback, MatchFeedbackSummary, PublicCatalog, ServiceItem } from '@makeup-tool/contracts'
import { isPublicArtist, isPublicWork } from './index.js'
import { canServeGender, isGender } from './genderPolicy.js'

export const MATCH_STRATEGY_VERSION = 'campus-gender-rules-v2'
const numeral: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
function chinesePeople(value: string): number {
  if (/^\d+$/.test(value)) return Number(value)
  let total = 0, digit = 0
  for (const character of value) {
    if (character === '十' || character === '百') { total += (digit || 1) * (character === '十' ? 10 : 100); digit = 0 }
    else digit = numeral[character] ?? 0
  }
  return total + digit
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const optionalBoolean = (value: unknown) => typeof value === 'boolean' ? value : undefined

export function normalizeMakeupDemand(value: unknown, config: AppConfig): MakeupDemand {
  const input = object(value)
  const areaId = text(input.areaId, 80)
  const scene = text(input.scene, 30)
  const style = text(input.style, 30)
  const budget = typeof input.budgetPerPerson === 'number' ? input.budgetPerPerson : undefined
  const people = typeof input.people === 'number' && Number.isInteger(input.people) ? input.people : 1
  const date = text(input.date, 10)
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
  const finishTime = text(input.finishTime, 5)
  return {
    areaId: config.areas.some((area) => area.enabled && area.id === areaId) ? areaId : '',
    scene: config.sceneTags.includes(scene) ? scene : '',
    style: config.styleTags.includes(style) ? style : '',
    ...(budget !== undefined && Number.isFinite(budget) && budget >= 0 && budget <= 100000 ? { budgetPerPerson: budget } : {}),
    people: Math.min(100, Math.max(1, people)),
    ...(validDate ? { date } : {}),
    ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(finishTime) ? { finishTime } : {}),
    ...(optionalBoolean(input.needsHair) === undefined ? {} : { needsHair: input.needsHair as boolean }),
    ...(optionalBoolean(input.onSite) === undefined ? {} : { onSite: input.onSite as boolean }),
    notes: text(input.notes, 500),
  }
}

export function demandQuestions(demand: MakeupDemand): string[] {
  const questions: string[] = []
  if (!demand.areaId) questions.push('请选择服务地区')
  if (!demand.scene) questions.push('请选择使用场景')
  if (demand.budgetPerPerson === undefined) questions.push('请确认每人预算，也可以保持不限')
  if (!demand.date) questions.push('具体服务日期尚未确认')
  if (demand.needsHair === undefined) questions.push('是否需要发型服务？')
  return questions
}

export function parseDemandLocally(input: string, config: AppConfig): DemandParseResult {
  const content = input.trim().slice(0, 500)
  const regionText = (value: string) => value.replace(/[（）()\s]/g, '')
  const compactContent = regionText(content)
  const areaAliases: Record<string, string[]> = { 'scnu-gz-university-town': ['华南师范大学广州校区大学城校园', '华师大学城'] }
  const area = config.areas.filter((item) => item.enabled).sort((a, b) => b.shortName.length - a.shortName.length).find((item) => [item.name, item.shortName, ...(areaAliases[item.id] ?? [])].some(alias => compactContent.includes(regionText(alias))))
  const sceneAliases: Record<string, string[]> = { 毕业照: ['毕业照', '毕业拍照'], 写真拍摄: ['写真', '拍照', '摄影'], 舞台演出: ['演出', '舞台', '社团'], 角色扮演: ['角色', 'cos', '漫展'], 婚礼: ['婚礼', '结婚', '新娘'], 日常: ['日常', '约会'] }
  const sceneMatches = config.sceneTags.map((tag) =>
  {
    const aliases = (sceneAliases[tag] ?? [tag]).filter((alias) => content.toLowerCase().includes(alias))
    return { tag, length: Math.max(0, ...aliases.map((alias) => alias.length)) }
  }).filter((item) => item.length > 0)
  sceneMatches.sort((left, right) => Number(left.tag === '日常') - Number(right.tag === '日常') || right.length - left.length)
  const scene = sceneMatches[0]?.tag ?? ''
  const style = config.styleTags.find((tag) => content.includes(tag)) ?? (content.includes('清透') || content.includes('自然') ? '日常妆' : '')
  const budgetMatch = content.match(/(?:每人|人均|预算)[^\d]{0,8}(\d{1,6})(?:\s*[—\-~至到]\s*(\d{1,6}))?/)
    ?? content.match(/(?:¥|￥)(\d{1,6})/)
    ?? content.match(/(\d{1,6})\s*(?:元|块)/)
  const count = content.match(/(\d+|[零〇一两二三四五六七八九十百]+)\s*(?:个)?人/)
  const people = count ? chinesePeople(count[1]!) : 1
  const rawDate = content.match(/(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})/)
  const date = rawDate ? `${rawDate[1]}-${rawDate[2]!.padStart(2, '0')}-${rawDate[3]!.padStart(2, '0')}` : undefined
  const finish = content.match(/(?:完成|结束|出门|到场|之前|前)[^\d]{0,4}(\d{1,2}):(\d{2})/) ?? content.match(/(\d{1,2}):(\d{2})\s*(?:前|完成|结束)/)
  const needsHair = /(?:不需要|不要|不含|不用|无需).{0,3}(?:发型|盘发)/.test(content) ? false : /发型|盘发/.test(content) ? true : undefined
  const onSite = /(?:不需要|不要|不用|无需).{0,3}上门|到店/.test(content) ? false : /上门/.test(content) ? true : undefined
  const totalBudget = /(?:总预算|一共|合计|总共)/.test(content) && !/每人|人均/.test(content)
  const demand = normalizeMakeupDemand({ areaId: area?.id, scene, style, budgetPerPerson: totalBudget ? undefined : budgetMatch ? Number(budgetMatch[2] ?? budgetMatch[1]) : undefined, people, date, finishTime: finish ? `${finish[1]!.padStart(2, '0')}:${finish[2]}` : undefined, needsHair, onSite, notes: content }, config)
  const questions = demandQuestions(demand)
  if (people < 1 || people > 100) questions.unshift('识别的人数超出 1—100 人范围，请核对人数并联系确认团体能力')
  if (totalBudget) questions.unshift('识别到总预算，请在需求卡中确认每人预算')
  return { demand, source: 'rules', questions, notice: '当前使用本地规则整理需求；请核对需求卡后匹配。' }
}

export function demandSignature(demand: MakeupDemand): string {
  return [demand.areaId, demand.scene, demand.style, demand.budgetPerPerson === undefined ? 'any' : Math.floor(demand.budgetPerPerson / 100), demand.people === 1 ? 'single' : 'group', demand.needsHair ?? 'unknown', demand.onSite ?? 'unknown'].join('|')
}

function knownPerPersonPrice(service: ServiceItem, people: number): number | undefined {
  if (service.referencePrice <= 0) return undefined
  if (/人|位/.test(service.priceUnit)) return service.referencePrice
  return people === 1 && /次|单|套/.test(service.priceUnit) ? service.referencePrice : undefined
}

function serviceMentionsScene(service: ServiceItem, scene: string): boolean {
  const aliases: Record<string, string[]> = { 毕业照: ['毕业照', '毕业'], 写真拍摄: ['写真', '拍摄'], 舞台演出: ['舞台', '演出'], 角色扮演: ['角色', 'cos'], 婚礼: ['婚礼', '新娘'], 日常: ['日常'] }
  const description = `${service.name} ${service.description}`.toLowerCase()
  return (aliases[scene] ?? [scene]).some((alias) => description.includes(alias))
}

function serviceIncludesHair(service: ServiceItem): boolean {
  const statements = [service.description, ...(service.inclusions ?? [])]
  const denial = /(?:不含|不包含|不提供|不支持|无|另收费|另计|需另|不做).{0,5}(?:发型|盘发)|(?:发型|盘发).{0,8}(?:另收费|另计|不含|不包含|需另|需要加钱|需加钱|额外收费|加收)/
  if (statements.some((statement) => denial.test(statement))) return false
  return statements.some((statement) => /发型|盘发/.test(statement))
}

export function rankMakeupCandidates(demand: MakeupDemand, catalog: PublicCatalog, feedback: MatchFeedback[] = [], consumerGender?: import('@makeup-tool/contracts').Gender, options: { limit?: number; serviceId?: string } = {}): MatchCandidate[]
{
  if (!demand.areaId || !demand.scene) return []
  const signature = demandSignature(demand)
  return catalog.artists.filter(isPublicArtist).filter((artist) => !isGender(consumerGender) || canServeGender(consumerGender, artist.gender, artist.serviceGenderScope)).filter((artist) => artist.areaIds.includes(demand.areaId)).flatMap((artist): MatchCandidate[] => {
    const works = catalog.works.filter((work) => work.artistId === artist.id && isPublicWork(work, artist))
    const sceneWorks = works.filter((work) => work.scene === demand.scene)
    if (!artist.scenes.includes(demand.scene) && !sceneWorks.length) return []
    if (demand.style && !artist.styles.includes(demand.style) && !works.some((work) => work.style === demand.style || work.tags.includes(demand.style))) return []
    // 存在明确适用于该场景的服务时，不用其他场景的低价服务替代它。
    const sceneServices = artist.services.filter((service) => serviceMentionsScene(service, demand.scene))
    const weddingDay = demand.scene === '婚礼' && /跟妆|婚礼当天|结婚当天/.test(demand.notes.replace(/(?:不需要|不要|无需|不用).{0,3}跟妆/g, ''))
    const baseServices = (sceneServices.length ? sceneServices : artist.services).filter((service) => !weddingDay || !/试妆|体验/.test(`${service.name} ${service.description}`))
    const dayServices = weddingDay ? baseServices.filter((service) => /跟妆|婚礼当天|结婚当天/.test(`${service.name} ${service.description}`)) : []
    const services = (dayServices.length ? dayServices : baseServices).filter((service) => Number.isFinite(service.referencePrice) && service.referencePrice >= 0 && !(demand.onSite && service.supportsOnSite === false) && !(service.maxPeople !== undefined && service.maxPeople < demand.people)).filter((service) => {
      const price = knownPerPersonPrice(service, demand.people)
      return demand.budgetPerPerson === undefined || price === undefined || price <= demand.budgetPerPerson
    }).filter(service => !options.serviceId || service.id === options.serviceId).sort((a, b) => a.referencePrice - b.referencePrice)
    const service = services[0]
    if (!service) return []
    const reasons = ['服务地区覆盖你的选择', sceneWorks.length ? `有${demand.scene}场景作品可查看` : `资料中注明提供${demand.scene}服务`]
    const confirmations: string[] = ['具体档期和最终报价需发布者确认']
    if (isGender(consumerGender)) reasons.unshift(artist.gender === consumerGender ? '同性化妆师优先推荐' : '该化妆师明确愿意服务所有性别')
    else confirmations.push('预约前需补全本人性别并核对化妆师接约范围')
    if (!serviceMentionsScene(service, demand.scene)) confirmations.push(`该项服务是否适用于${demand.scene}需确认`)
    if (demand.scene === '婚礼' && /试妆|体验/.test(service.name)) confirmations.push('当前参考的是试妆服务，婚礼当天服务与费用需另行确认')
    if (weddingDay) confirmations.push('婚礼当天跟妆范围与时长需确认')
    let score = 40 + (sceneWorks.length ? 20 : 10)
    if (demand.style) { score += 15; reasons.push(`风格包含${demand.style}`) }
    const price = knownPerPersonPrice(service, demand.people)
    if (price !== undefined && demand.budgetPerPerson !== undefined) { reasons.push('该项服务参考价在每人预算内'); score += 15 }
    else if (demand.people > 1 && price === undefined) confirmations.push('团体每人价格尚未确认')
    else if (price === undefined) confirmations.push('该项服务的每人费用尚未确认')
    if (demand.needsHair) {
      if (serviceIncludesHair(service)) { reasons.push('服务说明包含发型'); score += 5 }
      else confirmations.push('发型是否包含及费用需确认')
    }
    if (demand.onSite) {
      if (service.supportsOnSite) { reasons.push('发布者注明支持上门'); score += 5 }
      else confirmations.push('是否支持上门需确认')
    }
    if (demand.people > 1 && service.maxPeople === undefined) confirmations.push('团体人数与所需化妆师数量需确认')
    if (demand.finishTime) confirmations.push(`能否在${demand.finishTime}前完成需确认`)
    const matchedTags = [...new Set(works.flatMap((work) => work.tags).filter((tag) => tag.length >= 2 && demand.notes.includes(tag) && !demand.notes.includes(`不要${tag}`) && !demand.notes.includes(`不喜欢${tag}`)))].slice(0, 3)
    if (matchedTags.length) { score += matchedTags.length * 2; reasons.push(`作品标签符合：${matchedTags.join('、')}`) }
    const latest = new Map<string, MatchFeedback>()
    feedback.filter((item) => item.artistId === artist.id && item.demandSignature === signature && item.kind !== 'contact_intent').forEach((item) => { const previous = latest.get(item.sessionId); if (!previous || item.createdAt >= previous.createdAt) latest.set(item.sessionId, item) })
    const adjustment = Math.max(-10, Math.min(10, [...latest.values()].reduce((sum, item) => sum + (item.kind === 'suitable' ? 3 : -5), 0)))
    if (adjustment) reasons.push('已参考此设备相似需求的反馈')
    const representative = sceneWorks.find((work) => !demand.style || work.style === demand.style) ?? sceneWorks[0] ?? works[0]
    return [{ artistId: artist.id, serviceId: service.id, ...(representative ? { workId: representative.id } : {}), referencePrice: service.referencePrice, priceUnit: service.priceUnit, reasons, confirmations: [...new Set(confirmations)], score: score + adjustment, strategyVersion: MATCH_STRATEGY_VERSION }]
  }).sort((a, b) => (isGender(consumerGender) ? Number(catalog.artists.find(artist => artist.id === b.artistId)?.gender === consumerGender) - Number(catalog.artists.find(artist => artist.id === a.artistId)?.gender === consumerGender) : 0) || b.score - a.score || a.artistId.localeCompare(b.artistId)).slice(0, Math.max(1, Math.min(12, options.limit ?? 5)))
}

export function summarizeMatchFeedback(feedback: MatchFeedback[]): MatchFeedbackSummary {
  const summary: MatchFeedbackSummary = { sessions: new Set(feedback.map((item) => item.sessionId)).size, suitable: 0, unsuitable: 0, contactIntent: 0, reasons: {} }
  const latest = new Map<string, MatchFeedback>()
  const contacts = new Set<string>()
  for (const item of feedback) {
    const key = `${item.sessionId}:${item.artistId}`
    if (item.kind === 'contact_intent') { contacts.add(key); continue }
    const previous = latest.get(key)
    if (!previous || item.createdAt >= previous.createdAt) latest.set(key, item)
  }
  summary.contactIntent = contacts.size
  for (const item of latest.values()) {
    if (item.kind === 'suitable') summary.suitable++
    else { summary.unsuitable++; if (item.reason) summary.reasons[item.reason] = (summary.reasons[item.reason] ?? 0) + 1 }
  }
  return summary
}

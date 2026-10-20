import type { Booking, Gender, MakeupDemand, MakeupScheduleAssignment, MakeupScheduleDraft, MakeupScheduleOptions, MatchCandidate, PublicAvailabilitySnapshot, PublicBusyInterval, PublicCatalog } from '@makeup-tool/contracts'
import { bookingCalendarDate, toBookingInstant } from './booking.js'
import { isEnabledCampusArea } from './campusPilot.js'
import { isGender } from './genderPolicy.js'
import { rankMakeupCandidates } from './matching.js'

const minuteMs = 60_000
const slotMs = 15 * minuteMs
const dayMs = 86400_000

export function isEffectiveBookingBlock(booking: Pick<Booking, 'startAt' | 'createdAt' | 'expiresAt'> & { status: string }, at = Date.now(), deadline?: number): boolean
{
  if (booking.status === 'CONFIRMED') return true
  if (booking.status !== 'REQUESTED') return false
  const expiresAt = deadline ?? (booking.expiresAt ? Date.parse(booking.expiresAt) : Math.min(Date.parse(booking.createdAt) + dayMs, Date.parse(booking.startAt)))
  return !Number.isFinite(expiresAt) || expiresAt > at
}

export function rankMakeupScheduleCandidates(demand: MakeupDemand, catalog: PublicCatalog, consumerGender?: Gender): MatchCandidate[]
{
  return rankMakeupCandidates({ ...demand, people: 1 }, catalog, [], consumerGender, { limit: 12 })
}

export function normalizePublicAvailabilityQuery(value: unknown, at = Date.now()): { artistIds: string[]; date: string }
{
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('档期查询参数不正确')
  const input = value as Record<string, unknown>
  if (!Array.isArray(input.artistIds) || !input.artistIds.length || input.artistIds.length > 12 || input.artistIds.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id))) throw new Error('每次可查询1至12位化妆师')
  if (typeof input.date !== 'string') throw new Error('请选择档期日期')
  let start = NaN
  try
  {
    start = Date.parse(toBookingInstant(input.date, '00:00'))
  }
  catch
  {
    throw new Error('请选择有效档期日期')
  }
  const today = bookingCalendarDate(new Date(at).toISOString())
  if (input.date < today || input.date > bookingCalendarDate(new Date(at + 180 * dayMs).toISOString()) || !Number.isFinite(start)) throw new Error('仅可查询今天起未来180天的档期')
  return { artistIds: [...new Set(input.artistIds as string[])], date: input.date }
}

export function publicBusyIntervals(intervals: PublicBusyInterval[], date: string): PublicBusyInterval[]
{
  if (!Array.isArray(intervals) || intervals.some(item => !item || !Number.isFinite(Date.parse(item.startAt)) || !Number.isFinite(Date.parse(item.endAt)) || Date.parse(item.endAt) <= Date.parse(item.startAt))) throw new Error('已登记档期资料不完整，请联系核对')
  const start = Date.parse(toBookingInstant(date, '00:00'))
  const end = start + dayMs
  const ordered = intervals.map(item => ({ start: Math.max(start, Date.parse(item.startAt)), end: Math.min(end, Date.parse(item.endAt)) })).filter(item => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start).sort((a, b) => a.start - b.start)
  const merged: Array<{ start: number; end: number }> = []
  for (const item of ordered)
  {
    const previous = merged[merged.length - 1]
    if (previous && item.start <= previous.end) previous.end = Math.max(previous.end, item.end)
    else merged.push({ start: item.start, end: item.end })
  }
  return merged.map(item => ({ startAt: new Date(item.start).toISOString(), endAt: new Date(item.end).toISOString() }))
}

function scheduleResult(demand: MakeupDemand, options: MakeupScheduleOptions): MakeupScheduleDraft
{
  return {
    status: 'needs_information',
    message: '',
    assignments: [],
    unassignedPeople: demand.people,
    confirmations: [],
    assumptions: [
      `试算起点为${options.windowStartTime}；实际开工时间需化妆师确认`,
      `每位按服务填写的时长计算，占用时间向上取整至15分钟；相邻服务及已登记占用前后各预留${options.bufferMinutes}分钟`,
      '每位化妆师同一时间只服务1人；未填写人数上限的服务仅分配1人',
      '草案不锁定档期，已登记日程无冲突不代表化妆师已确认接约，提交前仍需重新核对',
    ],
  }
}

function mergeAssignments(rows: MakeupScheduleAssignment[], bufferMs: number): MakeupScheduleAssignment[]
{
  const merged: MakeupScheduleAssignment[] = []
  for (const item of rows.sort((a, b) => a.artistId.localeCompare(b.artistId) || a.startAt.localeCompare(b.startAt)))
  {
    const previous = merged[merged.length - 1]
    if (previous && previous.artistId === item.artistId && previous.serviceId === item.serviceId && Date.parse(item.startAt) === Date.parse(previous.endAt) + bufferMs && Date.parse(item.endAt) - Date.parse(previous.startAt) <= 8 * 3600_000)
    {
      previous.people += item.people
      previous.endAt = item.endAt
    }
    else merged.push({ ...item })
  }
  return merged.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.artistId.localeCompare(b.artistId))
}

export function buildMakeupSchedule(demand: MakeupDemand, catalog: PublicCatalog, snapshot: PublicAvailabilitySnapshot | undefined, options: MakeupScheduleOptions, consumerGender?: Gender, at = Date.now()): MakeupScheduleDraft
{
  const result = scheduleResult(demand, options)
  if (!Number.isInteger(demand.people) || demand.people < 1 || demand.people > 12)
  {
    result.message = '自动草案支持1至12人；更大团体请联系管理团队确认'
    return result
  }
  if (!demand.date || !demand.finishTime || !demand.areaId || !demand.scene)
  {
    result.message = '请补全地区、场景、服务日期与最晚完成时间后试算'
    return result
  }
  if (!isGender(consumerGender))
  {
    result.message = '请先补全本人性别，以核对化妆师接约范围'
    return result
  }
  if (!isEnabledCampusArea(demand.areaId) || !catalog.config.areas.some(item => item.id === demand.areaId && item.enabled))
  {
    result.status = 'no_solution'
    result.message = '所选地区暂未开放预约，请选择已开放校区'
    return result
  }
  let start: number, finish: number
  try
  {
    normalizePublicAvailabilityQuery({ artistIds: ['schedule'], date: demand.date }, at)
    start = Date.parse(toBookingInstant(demand.date, options.windowStartTime))
    finish = Date.parse(toBookingInstant(demand.date, demand.finishTime))
  }
  catch
  {
    result.message = '服务日期或试算时间无效，请重新确认'
    return result
  }
  if (!Number.isInteger(options.bufferMinutes) || options.bufferMinutes < 0 || options.bufferMinutes > 120 || options.bufferMinutes % 15 || start % slotMs)
  {
    result.message = '试算起点及周转时间需按15分钟设置'
    return result
  }
  start = Math.max(start, Math.ceil((at + 1) / slotMs) * slotMs)
  if (finish <= start)
  {
    result.status = 'no_solution'
    result.message = '最晚完成时间前没有可用试算窗口，请调整日期或完成时间'
    return result
  }
  const checkedAt = Date.parse(snapshot?.checkedAt ?? '')
  if (!snapshot || snapshot.date !== demand.date || !Number.isFinite(checkedAt) || checkedAt > at + minuteMs || at - checkedAt > 5 * minuteMs)
  {
    result.message = '请重新查询该日期的已登记档期后试算'
    return result
  }
  result.checkedAt = snapshot.checkedAt
  const bufferMs = options.bufferMinutes * minuteMs
  const slots: Array<MakeupScheduleAssignment & { score: number }> = []
  let missing = false
  let candidateCount = 0
  for (const artist of catalog.artists)
  {
    const candidates = artist.services.flatMap(service => rankMakeupCandidates({ ...demand, people: 1 }, { ...catalog, artists: [artist] }, [], consumerGender, { serviceId: service.id }))
    if (!candidates.length) continue
    candidateCount++
    const availability = snapshot.artists.find(item => item.artistId === artist.id)
    if (!availability?.checked)
    {
      missing = true
      continue
    }
    let busy
    try
    {
      busy = publicBusyIntervals(availability.busy, demand.date).map(item => ({ start: Date.parse(item.startAt) - bufferMs, end: Date.parse(item.endAt) + bufferMs }))
    }
    catch
    {
      missing = true
      continue
    }
    const alternatives = candidates.flatMap(candidate =>
    {
      const service = artist.services.find(item => item.id === candidate.serviceId)!
      if (!Number.isInteger(service.durationMinutes) || service.durationMinutes! <= 0 || service.durationMinutes! > 480)
      {
        missing = true
        return []
      }
      const durationMinutes = service.durationMinutes!
      const slotMinutes = Math.ceil(durationMinutes / 15) * 15
      const capacity = service.maxPeople === undefined ? 1 : Math.max(0, Math.min(demand.people, Math.floor(service.maxPeople)))
      const serviceSlots: Array<MakeupScheduleAssignment & { score: number }> = []
      let cursor = start
      for (let person = 0; person < capacity; person++)
      {
        let conflict = busy.find(item => cursor < item.end && item.start < cursor + slotMinutes * minuteMs)
        while (conflict)
        {
          cursor = Math.ceil(conflict.end / slotMs) * slotMs
          conflict = busy.find(item => cursor < item.end && item.start < cursor + slotMinutes * minuteMs)
        }
        if (cursor + slotMinutes * minuteMs > finish) break
        serviceSlots.push({ artistId: artist.id, serviceId: service.id, people: 1, startAt: new Date(cursor).toISOString(), endAt: new Date(cursor + slotMinutes * minuteMs).toISOString(), durationMinutes, slotMinutes, score: candidate.score })
        cursor += (slotMinutes + options.bufferMinutes) * minuteMs
      }
      return [{ candidate, service, serviceSlots }]
    })
    const choice = alternatives.sort((a, b) => b.serviceSlots.length - a.serviceSlots.length || (a.serviceSlots.at(-1)?.endAt ?? 'z').localeCompare(b.serviceSlots.at(-1)?.endAt ?? 'z') || a.service.referencePrice - b.service.referencePrice)[0]
    if (!choice) continue
    const { candidate, service, serviceSlots } = choice
    slots.push(...serviceSlots)
    result.confirmations.push(...candidate.confirmations.filter(item => !item.startsWith('能否在') && !item.includes('团体人数与所需化妆师数量')))
    if (demand.people > 1 && !/人|位/.test(service.priceUnit)) result.confirmations.push('当前服务价格单位不是每人，团体总价需另行确认')
    if (service.maxPeople === undefined) result.confirmations.push(`${artist.displayName}的服务未填写人数上限，本草案仅按1人安排`)
  }
  const selected = slots.sort((a, b) => a.endAt.localeCompare(b.endAt) || b.score - a.score || a.artistId.localeCompare(b.artistId)).slice(0, demand.people)
  result.unassignedPeople = demand.people - selected.length
  result.confirmations = [...new Set(result.confirmations)]
  if (result.unassignedPeople)
  {
    result.status = missing ? 'needs_information' : 'no_solution'
    result.message = missing ? `服务时长或档期资料不足，尚有${result.unassignedPeople}人无法排入；请补充资料或联系确认` : candidateCount ? `完成时间前的已登记可用窗口不足，尚有${result.unassignedPeople}人无法排入；可调整时间、人数或条件` : '没有符合地区、场景、预算与接约范围的候选，请调整需求'
    return result
  }
  result.assignments = mergeAssignments(selected.map(({ score: _score, ...item }) => item), bufferMs)
  result.status = 'draft'
  result.message = `已按服务时长与已登记占用生成${demand.people}人草案，待各化妆师确认`
  return result
}

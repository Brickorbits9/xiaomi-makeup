import { normalizeBookingDemand } from './bookingDemand.js'
import { BookingStatus, CampaignStatus, type AvailabilityInput, type Booking, type BookingInput, type CampaignInput, type ClientRecordInput, type ContentRiskFlag } from '@makeup-tool/contracts'

const hasText = (value: unknown, min: number, max: number) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max
const instant = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|\+08:00)$/.test(value)) return NaN
  const at = Date.parse(value)
  if (!Number.isFinite(at)) return NaN
  const local = new Date(at + (value.endsWith('+08:00') ? 8 * 3600_000 : 0)).toISOString().slice(0, 19)
  return local === value.slice(0, 19) ? at : NaN
}

/** Guangzhou pilot calendar consistently uses UTC+8 business time. */
export function bookingCalendarDate(value: string): string { const at = Date.parse(value); return Number.isFinite(at) ? new Date(at + 8 * 3600_000).toISOString().slice(0, 10) : '' }
export function bookingTimeLabel(value: string): string { const at = Date.parse(value); return Number.isFinite(at) ? new Date(at + 8 * 3600_000).toISOString().slice(11, 16) : '' }
export function toBookingInstant(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('请选择有效日期和时间')
  const at = Date.parse(`${date}T${time}:00+08:00`)
  if (!Number.isFinite(at)) throw new Error('日期和时间无效')
  const result = new Date(at).toISOString()
  if (bookingCalendarDate(result) !== date || bookingTimeLabel(result) !== time) throw new Error('日期和时间无效')
  return result
}
function intervalErrors(input: { startAt: string; endAt: string }, maximumHours: number, at: number): string[] {
  const start = instant(input.startAt), end = instant(input.endAt)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return ['日期和时间格式不正确']
  const errors: string[] = []
  if (start <= at) errors.push('开始时间必须在当前时间之后')
  if (start > at + 180 * 86400_000) errors.push('仅开放未来180天的时间')
  if (end <= start || end - start > maximumHours * 3600_000) errors.push(`结束时间应晚于开始时间，且间隔不超过${maximumHours}小时`)
  if (start % 900_000 || end % 900_000) errors.push('时间请按15分钟为间隔选择')
  if (bookingCalendarDate(input.startAt) !== bookingCalendarDate(new Date(end - 1).toISOString())) errors.push('请选择同一天内的时间段')
  return errors
}
export function validateBooking(input: BookingInput, at = Date.now()): string[] {
  const errors = intervalErrors(input, 8, at)
  if (!hasText(input.artistId, 1, 100) || !hasText(input.serviceId, 1, 100)) errors.push('请选择化妆师与服务')
  if (!hasText(input.consumerName, 1, 40)) errors.push('联系人姓名需为1至40字')
  if (!Number.isInteger(input.people) || input.people < 1 || input.people > 100) errors.push('人数需为1至100的整数')
  if (!hasText(input.location, 2, 120)) errors.push('请填写2至120字的服务地点')
  if (!hasText(input.notes, 0, 500)) errors.push('预约备注不可超过500字')
  if (input.contactConfirmed !== true) errors.push('请先通过公开微信号沟通，并确认服务和时间')
  if (typeof input.archiveConsent !== 'boolean') errors.push('请选择是否授权建立客户档案')
  if (input.consentReceiptId !== undefined && !hasText(input.consentReceiptId, 1, 100)) errors.push('授权凭证格式不正确')
  return errors
}
export function validateAvailability(input: AvailabilityInput, at = Date.now()): string[] { const errors = intervalErrors(input, 24, at); if (!hasText(input.note, 0, 120)) errors.push('日程备注不可超过120字'); return errors }
export function bookingOverlaps(a: { startAt: string; endAt: string }, b: { startAt: string; endAt: string }): boolean { return Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt) }
export function isBlockingBooking(status: BookingStatus): boolean { return status === BookingStatus.REQUESTED || status === BookingStatus.CONFIRMED }
export function assertBookingTransition(booking: Pick<Booking, 'status' | 'startAt' | 'endAt'>, next: BookingStatus, actor: 'consumer' | 'artist', at = Date.now()): void {
  const future = Date.parse(booking.startAt) > at
  const valid = actor === 'consumer'
    ? next === BookingStatus.CANCELLED && isBlockingBooking(booking.status) && future
    : (booking.status === BookingStatus.REQUESTED && future && [BookingStatus.CONFIRMED, BookingStatus.DECLINED].includes(next))
      || (booking.status === BookingStatus.CONFIRMED && next === BookingStatus.CANCELLED && future)
      || (booking.status === BookingStatus.CONFIRMED && next === BookingStatus.COMPLETED && Date.parse(booking.endAt) <= at)
  if (!valid) throw new Error('预约状态已变化或当前身份不能执行此操作，请刷新后重试')
}
export function validateClientRecord(input: ClientRecordInput): string[] {
  const errors: string[] = []
  if (!hasText(input.name, 1, 40)) errors.push('客户称呼需为1至40字')
  if (input.phone && !/^\+?\d[\d -]{5,24}$/.test(input.phone)) errors.push('客户电话格式不正确')
  if (!hasText(input.phone, 0, 30) || !hasText(input.wechatId, 0, 60)) errors.push('联系方式长度不正确')
  if (!hasText(input.preferences, 0, 500) || !hasText(input.preparationNotes, 0, 500)) errors.push('偏好和准备备注各不可超过500字')
  if (input.consentConfirmed !== true) errors.push('请确认已获得客户建立档案的授权')
  return errors
}
export function validateCampaign(input: CampaignInput, at = Date.now()): string[] {
  const errors: string[] = []
  if (!hasText(input.title, 2, 60) || !hasText(input.description, 5, 1000)) errors.push('活动标题需为2至60字，介绍需为5至1000字')
  if (!hasText(input.areaId, 1, 100) || !hasText(input.scene, 1, 40)) errors.push('请选择活动地区和场景')
  let dateAt = NaN
  try { dateAt = Date.parse(toBookingInstant(input.date, '00:00')) } catch { /* validation result below */ }
  if (!Number.isFinite(dateAt) || input.date < bookingCalendarDate(new Date(at).toISOString())) errors.push('活动日期不可早于今天')
  if (!Number.isInteger(input.people) || input.people < 1 || input.people > 10000) errors.push('活动人数需为1至10000的整数')
  if (input.budgetPerPerson !== undefined && (!Number.isFinite(input.budgetPerPerson) || input.budgetPerPerson < 0 || input.budgetPerPerson > 100000)) errors.push('每人参考预算不正确')
  if (typeof input.isSponsored !== 'boolean' || !hasText(input.sponsorName, input.isSponsored ? 1 : 0, 80)) errors.push('广告需填写赞助方名称')
  if (!Object.values(CampaignStatus).includes(input.status)) errors.push('活动状态不正确')
  if (!Array.isArray(input.assignedArtistIds) || input.assignedArtistIds.length > 100 || new Set(input.assignedArtistIds).size !== input.assignedArtistIds.length || input.assignedArtistIds.some((id) => !hasText(id, 1, 100))) errors.push('调配化妆师列表不正确')
  return errors
}
/** Hints for human review; a keyword match is not a judgement of legality. */
export function contentRiskFlags(text: string): ContentRiskFlag[] {
  const flags: ContentRiskFlag[] = []
  if (/裸聊|色情|色情服务|成人陪聊|性交易/.test(text)) flags.push('sexual')
  if (/博彩|赌博|赌场|六合彩|投注返利/.test(text)) flags.push('gambling')
  if (/贩毒|买卖毒品|冰毒|海洛因|大麻交易/.test(text)) flags.push('drugs')
  if (/(?:https?:\/\/|www\.|加群返利|下载.*(?:app|APP)|跳转外站)/i.test(text)) flags.push('redirect')
  if (/刷单返现|保证赚钱|先转账.*解冻|诈骗/.test(text)) flags.push('fraud')
  return flags
}

function payloadObject(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('请求参数格式不正确'); return value as Record<string, unknown> }
const textField = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const numberField = (value: unknown) => typeof value === 'number' ? value : NaN
function checked<T>(value: T, errors: string[]): T { if (errors.length) throw new Error(errors[0]); return value }
export function normalizeBookingInput(value: unknown, at = Date.now()): BookingInput {
  const p = payloadObject(value)
  const input: BookingInput = { artistId: textField(p.artistId), serviceId: textField(p.serviceId), consumerName: textField(p.consumerName), startAt: textField(p.startAt), endAt: textField(p.endAt), people: numberField(p.people), location: textField(p.location), notes: textField(p.notes), contactConfirmed: p.contactConfirmed === true, archiveConsent: p.archiveConsent as boolean }
  if (p.consentReceiptId !== undefined) input.consentReceiptId = typeof p.consentReceiptId === 'string' ? p.consentReceiptId.trim() : ''
  checked(input, validateBooking(input, at))
  if (p.demandSnapshot !== undefined) input.demandSnapshot = normalizeBookingDemand(p.demandSnapshot, input)
  return input
}
export function normalizeAvailabilityInput(value: unknown, at = Date.now()): AvailabilityInput { const p = payloadObject(value); const input = { startAt: textField(p.startAt), endAt: textField(p.endAt), note: textField(p.note) }; return checked(input, validateAvailability(input, at)) }
export function normalizeClientRecordInput(value: unknown): ClientRecordInput {
  const p = payloadObject(value)
  const input: ClientRecordInput = { ...(textField(p.id) ? { id: textField(p.id) } : {}), ...(textField(p.sourceBookingId) ? { sourceBookingId: textField(p.sourceBookingId) } : {}), name: textField(p.name), phone: textField(p.phone), wechatId: textField(p.wechatId), preferences: textField(p.preferences), preparationNotes: textField(p.preparationNotes), consentConfirmed: p.consentConfirmed === true }
  return checked(input, validateClientRecord(input))
}
export function normalizeCampaignInput(value: unknown, at = Date.now()): CampaignInput {
  const p = payloadObject(value)
  const input: CampaignInput = { ...(textField(p.id) ? { id: textField(p.id) } : {}), title: textField(p.title), areaId: textField(p.areaId), scene: textField(p.scene), date: textField(p.date), people: numberField(p.people), ...(p.budgetPerPerson === undefined ? {} : { budgetPerPerson: numberField(p.budgetPerPerson) }), description: textField(p.description), sponsorName: textField(p.sponsorName), isSponsored: p.isSponsored as boolean, status: p.status as CampaignStatus, assignedArtistIds: Array.isArray(p.assignedArtistIds) ? p.assignedArtistIds.map(textField) : [] }
  if (p.assignedArtistIds !== undefined && !Array.isArray(p.assignedArtistIds)) throw new Error('调配化妆师列表不正确')
  return checked(input, validateCampaign(input, at))
}

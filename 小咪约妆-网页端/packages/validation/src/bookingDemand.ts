import type { AppConfig, BookingInput, MakeupDemand } from '@makeup-tool/contracts'

function demandText(value: unknown, label: string, max: number, required = false): string
{
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim()))
  {
    throw new Error(`${label}不正确`)
  }
  return value.trim()
}

export function normalizeBookingDemand(value: unknown, booking: Pick<BookingInput, 'people' | 'startAt' | 'endAt'>): MakeupDemand
{
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('需求快照格式不正确')
  const input = value as Record<string, unknown>
  const people = input.people
  if (!Number.isInteger(people) || people !== booking.people) throw new Error('需求人数与预约人数不一致，请重新核对')
  const date = input.date === undefined ? undefined : demandText(input.date, '需求日期', 10)
  const bookingDate = new Date(Date.parse(booking.startAt) + 8 * 3600000).toISOString().slice(0, 10)
  if (date !== undefined && date !== bookingDate) throw new Error('需求日期与预约日期不一致，请重新核对')
  const finishTime = input.finishTime === undefined ? undefined : demandText(input.finishTime, '最晚完成时间', 5)
  if (finishTime !== undefined)
  {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(finishTime)) throw new Error('最晚完成时间不正确')
    if (Date.parse(booking.endAt) > Date.parse(`${bookingDate}T${finishTime}:00+08:00`)) throw new Error('预约结束时间晚于需求的最晚完成时间')
  }
  const budget = input.budgetPerPerson
  if (budget !== undefined && (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 0 || budget > 100000)) throw new Error('需求预算不正确')
  for (const field of ['needsHair', 'onSite'])
  {
    if (input[field] !== undefined && typeof input[field] !== 'boolean') throw new Error('需求选项不正确')
  }
  return {
    areaId: demandText(input.areaId, '需求校区', 80, true),
    scene: demandText(input.scene, '需求场景', 30),
    style: demandText(input.style, '需求风格', 30),
    people: people as number,
    notes: demandText(input.notes, '需求备注', 500),
    ...(budget === undefined ? {} : { budgetPerPerson: budget as number }),
    ...(date === undefined ? {} : { date }),
    ...(finishTime === undefined ? {} : { finishTime }),
    ...(input.needsHair === undefined ? {} : { needsHair: input.needsHair as boolean }),
    ...(input.onSite === undefined ? {} : { onSite: input.onSite as boolean }),
  }
}

export function assertBookingDemandContext(demand: MakeupDemand | undefined, artistAreaIds: string[], config: Pick<AppConfig, 'areas' | 'sceneTags' | 'styleTags'>): void
{
  if (!demand) return
  if (!config.areas.some((area) => area.id === demand.areaId && area.enabled) || !artistAreaIds.includes(demand.areaId)) throw new Error('该化妆师不在需求校区接约，请重新匹配')
  if (demand.scene && !config.sceneTags.includes(demand.scene)) throw new Error('需求场景已变化，请重新选择')
  if (demand.style && !config.styleTags.includes(demand.style)) throw new Error('需求风格已变化，请重新选择')
}

import type { AppConfig, Gender, ServiceGenderScope } from '@makeup-tool/contracts'
import { normalizeCampusPilotConfig } from './campusPilot.js'

export function isGender(value: unknown): value is Gender { return value === 'male' || value === 'female' }
export function isServiceGenderScope(value: unknown): value is ServiceGenderScope { return value === 'same_gender' || value === 'all' }

/** Eligibility always requires both self-reports and the artist's explicit policy. */
export function canServeGender(consumerGender: unknown, artistGender: unknown, scope: unknown): boolean {
  return isGender(consumerGender) && isGender(artistGender) && isServiceGenderScope(scope) && (scope === 'all' || consumerGender === artistGender)
}
export function getGenderBookingError(consumerGender: unknown, artistGender: unknown, scope: unknown): string | undefined {
  if (!isGender(consumerGender)) return '预约前请先在个人资料中选择本人性别（男 / 女）'
  if (!isGender(artistGender)) return '化妆师尚未补全本人性别，暂不能发起或接受新预约'
  if (!isServiceGenderScope(scope)) return '化妆师尚未明确接约范围，暂不能发起或接受新预约'
  if (!canServeGender(consumerGender, artistGender, scope)) return '该化妆师目前仅接同性预约，请选择愿意服务所有性别的化妆师'
  return undefined
}
/** Do not silently move existing artists or bookings into the campus pilot. */
export function getServiceAreaError(areaIds: readonly string[], config: Pick<AppConfig, 'areas'>, requireAll = true): string | undefined {
  const enabled = new Set(normalizeCampusPilotConfig({ ...config, id: 'main', defaultAreaId: '', styleTags: [], sceneTags: [], priceRanges: [], supportNotice: '', updatedAt: '' }).areas.filter(area => area.enabled).map(area => area.id))
  if (!areaIds.length || (requireAll ? areaIds.some(id => !enabled.has(id)) : !areaIds.some(id => enabled.has(id)))) return '当前仅开放试点校区服务，请选择已开放的服务地区'
  return undefined
}

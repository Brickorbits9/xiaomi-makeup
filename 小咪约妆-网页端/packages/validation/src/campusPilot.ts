import type { AppConfig, AreaOption } from '@makeup-tool/contracts'

/** Keep the original ID as the default so existing bookings and profiles retain their region. */
export const CAMPUS_PILOT_AREA_ID = 'sysu-zhuhai'

/** User-approved display order and availability, independent of stale stored configuration. */
export const CAMPUS_AREAS: readonly AreaOption[] = [
  { id: 'sysu-zhuhai', name: '中山大学（珠海校区）', shortName: '中大珠海', city: '珠海', enabled: true },
  { id: 'scnu-gz-university-town', name: '华南师范大学（广州大学城校区）', shortName: '华师大学城', city: '广州', enabled: true },
  { id: 'sysu-guangzhou-south', name: '中山大学（广州校区南校园）', shortName: '中大南校园', city: '广州', enabled: false },
  { id: 'sysu-guangzhou-north', name: '中山大学（广州校区北校园）', shortName: '中大北校园', city: '广州', enabled: false },
  { id: 'sysu-shenzhen', name: '中山大学（深圳校区）', shortName: '中大深圳', city: '深圳', enabled: false },
]
export const CAMPUS_AREA_IDS: readonly string[] = CAMPUS_AREAS.map(area => area.id)
export const ENABLED_CAMPUS_AREA_IDS: readonly string[] = CAMPUS_AREAS.filter(area => area.enabled).map(area => area.id)
export const CAMPUS_SUPPORT_NOTICE = '当前开放中山大学（珠海校区）与华南师范大学（广州大学城校区）；其他校区暂未开放。请先沟通费用、地点及取消约定，再回平台预约。透明化妆间筹备中，暂不接受场地预约。'
export function isEnabledCampusArea(id: string): boolean { return ENABLED_CAMPUS_AREA_IDS.includes(id) }

/** Keep legacy IDs for historical labels, while preventing stored flags from reopening them. */
export function normalizeCampusPilotConfig(config: AppConfig): AppConfig {
  return {
    ...config,
    defaultAreaId: CAMPUS_PILOT_AREA_ID,
    areas: [
      ...CAMPUS_AREAS.map(area => ({ ...area })),
      ...config.areas.filter(area => !CAMPUS_AREA_IDS.includes(area.id)).map(area => ({ ...area, enabled: false })),
    ],
    supportNotice: CAMPUS_SUPPORT_NOTICE,
  }
}

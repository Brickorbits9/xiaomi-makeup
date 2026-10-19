import { describe, expect, it } from 'vitest'
import { CAMPUS_AREAS, CAMPUS_AREA_IDS, ENABLED_CAMPUS_AREA_IDS, isEnabledCampusArea, normalizeCampusPilotConfig } from './campusPilot.js'
import type { AppConfig } from '@makeup-tool/contracts'

const baseConfig: AppConfig = { id: 'main', defaultAreaId: 'gdu-town', areas: [], styleTags: ['日常妆'], sceneTags: ['毕业照'], priceRanges: [], supportNotice: 'old', updatedAt: 'old' }
describe('approved campus configuration', () => {
  it('shows the five requested campuses in exact order and enables only the first two', () => {
    const result = normalizeCampusPilotConfig(baseConfig)
    expect(result.areas.map(area => area.name)).toEqual(['中山大学（珠海校区）', '华南师范大学（广州大学城校区）', '中山大学（广州校区南校园）', '中山大学（广州校区北校园）', '中山大学（深圳校区）'])
    expect(result.areas.map(area => area.id)).toEqual(CAMPUS_AREA_IDS)
    expect(result.areas.map(area => area.enabled)).toEqual([true, true, false, false, false])
    expect(ENABLED_CAMPUS_AREA_IDS).toEqual(['sysu-zhuhai', 'scnu-gz-university-town'])
    expect(result.defaultAreaId).toBe('sysu-zhuhai')
  })
  it('closes legacy and unapproved regions without relabelling or mutating stored data', () => {
    const input: AppConfig = { ...baseConfig, areas: [{ id: 'gdu-town', name: '广州大学城', shortName: '大学城', city: '广州', enabled: true }, { id: 'other', name: '社会地区', shortName: '其他', city: '其他', enabled: true }, ...CAMPUS_AREAS.map(area => ({ ...area, enabled: !area.enabled }))] }
    const result = normalizeCampusPilotConfig(input)
    expect(result.areas.filter(area => area.enabled).map(area => area.id)).toEqual(ENABLED_CAMPUS_AREA_IDS)
    expect(result.areas.find(area => area.id === 'gdu-town')).toMatchObject({ name: '广州大学城', enabled: false })
    expect(result.areas.filter(area => CAMPUS_AREA_IDS.includes(area.id))).toHaveLength(5)
    expect(input.areas[0]?.enabled).toBe(true)
    expect(result.styleTags).toEqual(input.styleTags)
    expect(normalizeCampusPilotConfig(result)).toEqual(result)
  })
  it.each([...CAMPUS_AREAS.map(area => [area.id, area.enabled] as const), ['gdu-town', false], ['unknown', false]] as const)('recognizes the availability of %s as %s', (id, enabled) => {
    expect(isEnabledCampusArea(id)).toBe(enabled)
  })
})

import { describe, expect, it } from 'vitest'
import type { Gender, MakeupDemand, PublicCatalog } from '@makeup-tool/contracts'
import { demoArtists, demoConfig, demoWorks } from '../../../apps/miniapp/src/data/seed'
import { canServeGender, getGenderBookingError, getServiceAreaError, isGender, normalizePersonalProfileInput, rankMakeupCandidates } from './index'

describe('self-reported gender and campus booking boundary', () => {
  it.each(['female', 'male'] as const)('persists the explicit %s choice', gender => {
    expect(normalizePersonalProfileInput({ nickname: '测试用户', avatar: '', bio: '', gender })).toMatchObject({ gender })
  })
  it.each([undefined, null, '', 'unknown', '女', '男', 1])('never infers an absent or invalid choice %s', gender => {
    expect(isGender(gender)).toBe(false)
    expect(() => normalizePersonalProfileInput({ nickname: '男性昵称', avatar: '/static/avatars/peach.svg', bio: '', gender })).toThrow('本人性别')
  })
  it.each([
    ['female', 'female', 'same_gender', true], ['male', 'male', 'same_gender', true],
    ['female', 'male', 'same_gender', false], ['male', 'female', 'same_gender', false],
    ['female', 'male', 'all', true], ['male', 'female', 'all', true],
    [undefined, 'male', 'all', false], ['female', undefined, 'all', false], ['female', 'female', undefined, false],
  ])('eligibility for consumer %s, artist %s and scope %s is %s', (consumer, artist, scope, eligible) => {
    expect(canServeGender(consumer, artist, scope)).toBe(eligible)
    expect(getGenderBookingError(consumer, artist, scope) === undefined).toBe(eligible)
  })
  it('puts a same-gender artist ahead of a higher-scoring all-gender artist and excludes opposite same-gender-only policies', () => {
    const artist = demoArtists[0]!
    const catalog: PublicCatalog = { config: demoConfig, works: [{ ...demoWorks[0]!, artistId: 'opposite-allowed' }], artists: [
      { ...artist, id: 'same', gender: 'female', serviceGenderScope: 'same_gender' },
      { ...artist, id: 'opposite-allowed', gender: 'male', serviceGenderScope: 'all' },
      { ...artist, id: 'opposite-denied', gender: 'male', serviceGenderScope: 'same_gender' },
      { ...artist, id: 'unset', gender: undefined } as unknown as typeof artist,
    ] }
    const demand: MakeupDemand = { areaId: 'sysu-zhuhai', scene: '日常', style: '', people: 1, notes: '' }
    const ranked = rankMakeupCandidates(demand, catalog, [], 'female')
    expect(ranked[1]!.score).toBeGreaterThan(ranked[0]!.score)
    expect(ranked.map(candidate => candidate.artistId)).toEqual(['same', 'opposite-allowed'])
    expect(rankMakeupCandidates(demand, catalog, [], undefined).length).toBe(4)
    expect(rankMakeupCandidates(demand, catalog, [], 'male' as Gender).some(candidate => candidate.artistId === 'same')).toBe(false)
  })
  it('applies the campus boundary even when stored configuration still enables a former region', () => {
    const config = { areas: [{ id: 'gdu-town', name: '广州大学城', shortName: '大学城', city: '广州', enabled: true }] }
    expect(getServiceAreaError(['gdu-town'], config)).toContain('试点校区')
    expect(getServiceAreaError(['sysu-zhuhai'], config)).toBeUndefined()
    expect(getServiceAreaError(['scnu-gz-university-town'], config)).toBeUndefined()
    for (const id of ['sysu-guangzhou-south', 'sysu-guangzhou-north', 'sysu-shenzhen']) expect(getServiceAreaError([id], { areas: [{ id, enabled: true }] } as typeof config)).toContain('试点校区')
    expect(getServiceAreaError(['sysu-zhuhai', 'gdu-town'], config)).toContain('试点校区')
    expect(getServiceAreaError(['sysu-zhuhai', 'gdu-town'], config, false)).toBeUndefined()
  })
})

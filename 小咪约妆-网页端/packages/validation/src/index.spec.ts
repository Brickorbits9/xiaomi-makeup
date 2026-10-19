import { describe, expect, it } from 'vitest'
import { AccountStatus, ReviewStatus, UserRole, type ArtistProfile, type Work } from '@makeup-tool/contracts'
import { filterWorks, isPublicWork, requireAdmin, toPublicContact, toggleFavoriteIds, validateArtistProfile, validateWork } from './index'

const artist: ArtistProfile = {
  id: 'artist-1', userId: 'user-1', displayName: '演示化妆师', avatar: '/avatar.jpg', bio: '演示资料，仅用于功能验收。',
  areaIds: ['gdu'], styles: ['日常妆'], scenes: ['日常'], referencePrice: 299, services: [{ id: 's1', name: '日常妆', description: '演示服务', referencePrice: 299, priceUnit: '次' }],
  serviceNotes: '', contacts: { wechatId: 'demo_wechat', phone: '13800000000', showWechat: true, showPhone: false, contactConsentAt: '2026-08-04', contactUpdatedAt: '2026-08-04' },
  status: ReviewStatus.APPROVED, disabled: false, isDemo: true, createdAt: '2026-08-04', updatedAt: '2026-08-04',
}
const work: Work = { id: 'w1', artistId: artist.id, image: '/work.jpg', title: '演示日常妆', description: '自然清透的日常妆容演示。', tags: ['清透'], style: '日常妆', scene: '日常', areaId: 'gdu', referencePrice: 299, status: ReviewStatus.APPROVED, rightsConfirmed: true, isDemo: true, createdAt: '2026-08-04', updatedAt: '2026-08-04' }

describe('公开数据边界', () => {
  it('只返回发布者明确授权的联系方式', () => expect(toPublicContact(artist)).toEqual({ wechatId: 'demo_wechat' }))
  it('待审核资料不返回联系方式', () => expect(toPublicContact({ ...artist, status: ReviewStatus.PENDING })).toEqual({}))
  it('待审核作品或未通过发布者均不公开', () => {
    expect(isPublicWork({ ...work, status: ReviewStatus.PENDING }, artist)).toBe(false)
    expect(isPublicWork(work, { ...artist, status: ReviewStatus.REJECTED })).toBe(false)
  })
})

describe('筛选与权限', () => {
  it('按地区、风格、场景与价格组合筛选', () => {
    expect(filterWorks([work], [artist], { query: '', areaId: 'gdu', style: '日常妆', scene: '日常', priceMax: 300 })).toHaveLength(1)
    expect(filterWorks([work], [artist], { query: '', areaId: 'other', style: '', scene: '' })).toHaveLength(0)
  })
  it('普通发布者不能调用管理员能力', () => expect(() => requireAdmin(UserRole.PUBLISHER, AccountStatus.ACTIVE)).toThrow('没有审核权限'))
  it('管理员白名单角色可调用审核能力', () => expect(() => requireAdmin(UserRole.ADMIN, AccountStatus.ACTIVE)).not.toThrow())
  it('收藏可添加、去重并再次取消', () => {
    expect(toggleFavoriteIds([], work.id)).toEqual([work.id])
    expect(toggleFavoriteIds([work.id, work.id], work.id)).toEqual([])
  })
})

describe('表单校验', () => {
  it('要求联系方式公开授权', () => {
    const { contactConsentAt: _removed, ...contacts } = artist.contacts
    expect(validateArtistProfile({ ...artist, contacts })).toContain('公开联系方式前需确认本人授权')
  })
  it('要求作品展示权确认', () => expect(validateWork({ ...work, rightsConfirmed: false })).toContain('请确认拥有作品展示权'))
})

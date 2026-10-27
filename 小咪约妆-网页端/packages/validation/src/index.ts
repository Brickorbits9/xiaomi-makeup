export * from './campusPilot.js'
export * from './genderPolicy.js'
import { isServiceGenderScope } from './genderPolicy.js'
import {
  AccountStatus,
  ErrorCode,
  ReviewStatus,
  UserRole,
  type ArtistProfile,
  type ArtistProfileInput,
  type PublicContact,
  type Work,
  type WorkFilters,
  type WorkInput,
} from '@makeup-tool/contracts'

export * from './matching.js'
export * from './assistant.js'
export * from './style-agent.js'
export * from './booking.js'
export * from './availability.js'
export * from './accountProfile.js'

export class DomainError extends Error {
  constructor(public readonly code: ErrorCode, message: string) {
    super(message)
    this.name = 'DomainError'
  }
}

export function toPublicContact(profile: Pick<ArtistProfile, 'contacts' | 'status' | 'disabled'>): PublicContact {
  if (profile.status !== ReviewStatus.APPROVED || profile.disabled) return {}
  const result: PublicContact = {}
  if (profile.contacts.showWechat && profile.contacts.contactConsentAt && profile.contacts.wechatId.trim()) {
    result.wechatId = profile.contacts.wechatId.trim()
  }
  if (profile.contacts.showPhone && profile.contacts.contactConsentAt && /^1[3-9]\d{9}$/.test(profile.contacts.phone)) {
    result.phone = profile.contacts.phone
  }
  return result
}

export function isPublicArtist(profile: Pick<ArtistProfile, 'status' | 'disabled'>): boolean {
  return profile.status === ReviewStatus.APPROVED && !profile.disabled
}

/** Preserve the public API contact without recomputing it from cleared private fields. */
export function toDisplayArtist(profile: ArtistProfile): ArtistProfile {
  const contact = isPublicArtist(profile) ? profile.publicContact ?? toPublicContact(profile) : {}
  return { ...profile, publicContact: contact, contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false } }
}

export function isPublicWork(work: Pick<Work, 'status' | 'rightsConfirmed'>, artist?: Pick<ArtistProfile, 'status' | 'disabled'>): boolean {
  return work.status === ReviewStatus.APPROVED && work.rightsConfirmed && Boolean(artist && isPublicArtist(artist))
}

export function filterWorks(works: Work[], artists: ArtistProfile[], filters: WorkFilters): Work[] {
  const publicArtistIds = new Set(artists.filter(isPublicArtist).map((artist) => artist.id))
  const query = filters.query.trim().toLowerCase()
  return works.filter((work) => {
    if (work.status !== ReviewStatus.APPROVED || !work.rightsConfirmed || !publicArtistIds.has(work.artistId)) return false
    if (filters.areaId && work.areaId !== filters.areaId) return false
    if (filters.style && work.style !== filters.style && !work.tags.includes(filters.style)) return false
    if (filters.scene && work.scene !== filters.scene && !work.tags.includes(filters.scene)) return false
    if (filters.priceMin !== undefined && work.referencePrice < filters.priceMin) return false
    if (filters.priceMax !== undefined && work.referencePrice > filters.priceMax) return false
    if (query && ![work.title, work.description, work.style, work.scene, ...work.tags].join(' ').toLowerCase().includes(query)) return false
    return true
  })
}

export function toggleFavoriteIds(ids: string[], id: string, limit = 200): string[] {
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.includes(id)) return unique.filter((item) => item !== id)
  return [id, ...unique].slice(0, Math.max(1, limit))
}

export function validateArtistProfile(input: ArtistProfileInput): string[] {
  const errors: string[] = []
  if (!isServiceGenderScope(input.serviceGenderScope)) errors.push('请选择接约范围：仅接同性或愿意服务所有性别')
  if (input.displayName.trim().length < 2 || input.displayName.trim().length > 30) errors.push('展示名称需为 2 至 30 个字符')
  if (!input.avatar.trim()) errors.push('请上传展示头像')
  if (input.bio.trim().length < 10 || input.bio.trim().length > 300) errors.push('个人介绍需为 10 至 300 个字符')
  if (!input.areaIds.length) errors.push('请至少选择一个服务地区')
  if (!input.styles.length) errors.push('请至少选择一个擅长风格')
  if (!Number.isFinite(input.referencePrice) || input.referencePrice < 0 || input.referencePrice > 100000) errors.push('参考价格不正确')
  if (!input.services.length) errors.push('请至少填写一个服务项目')
  if (input.contacts.showWechat && !input.contacts.wechatId.trim()) errors.push('公开微信号前请先填写微信号')
  if (input.contacts.showPhone && !/^1[3-9]\d{9}$/.test(input.contacts.phone)) errors.push('公开电话前请填写正确的手机号')
  if ((input.contacts.showWechat || input.contacts.showPhone) && !input.contacts.contactConsentAt) errors.push('公开联系方式前需确认本人授权')
  return errors
}

export function validateWork(input: WorkInput): string[] {
  const errors: string[] = []
  if (!input.image.trim()) errors.push('请上传作品图片')
  if (input.title.trim().length < 2 || input.title.trim().length > 40) errors.push('作品标题需为 2 至 40 个字符')
  if (input.description.trim().length < 5 || input.description.trim().length > 300) errors.push('作品说明需为 5 至 300 个字符')
  if (!input.style.trim() || !input.scene.trim() || !input.areaId.trim()) errors.push('请补全风格、场景和服务地区')
  if (!Number.isFinite(input.referencePrice) || input.referencePrice < 0 || input.referencePrice > 100000) errors.push('参考价格不正确')
  if (!input.rightsConfirmed) errors.push('请确认拥有作品展示权')
  return errors
}

export function requireAdmin(role: UserRole, status: AccountStatus): void {
  if (status !== AccountStatus.ACTIVE || role !== UserRole.ADMIN) {
    throw new DomainError(ErrorCode.PERMISSION_DENIED, '当前账号没有审核权限')
  }
}

export * from './serviceFees.js'
export * from './bookingDemand.js'

export * from './legalConsent.js'
export * from './legalDocuments.js'

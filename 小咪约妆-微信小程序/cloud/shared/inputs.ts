import { ErrorCode, type ArtistProfileInput, type WorkInput } from '@makeup-tool/contracts'
import { AppError, objectPayload } from './runtime'
import { isServiceGenderScope } from '@makeup-tool/validation'

function invalid(message = '提交的数据不完整或格式不正确'): never { throw new AppError(ErrorCode.VALIDATION_ERROR, message) }
function text(value: unknown, max: number, min = 0): string {
  if (typeof value !== 'string') invalid()
  const result = value.trim()
  if (result.length < min || result.length > max) invalid()
  return result
}
function price(value: unknown): number { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000) invalid('参考价格不正确'); return value }
function boolean(value: unknown): boolean { if (typeof value !== 'boolean') invalid(); return value }
function texts(value: unknown, count: number, length: number): string[] { if (!Array.isArray(value) || value.length > count) invalid(); return [...new Set(value.map((item) => text(item, length, 1)))] }
function date(value: unknown): string | undefined { if (value === undefined) return undefined; const result = text(value, 40, 1); if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) invalid('授权时间格式不正确'); return new Date(result).toISOString() }
function positive(value: unknown, max: number): number { if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) invalid(); return value }

/** Persist original CloudBase file IDs; temporary local image paths cannot survive a device change. */
export function imageReference(value: unknown): string {
  const result = text(value, 1000)
  if (result && (!/^(https?:\/\/|cloud:\/\/|\/static\/demo\/)/.test(result) || /^https?:\/\/tmp\//.test(result))) invalid('请先上传图片，再保存资料')
  return result
}

export function profileInput(payload: unknown): ArtistProfileInput {
  const data = objectPayload(payload)
  if (!isServiceGenderScope(data.serviceGenderScope)) invalid('请选择接约范围：仅接同性或愿意服务所有性别')
  const contacts = objectPayload(data.contacts)
  if (!Array.isArray(data.services) || data.services.length > 20) invalid('服务项目格式不正确')
  const services = data.services.map((value) => {
    const item = objectPayload(value)
    return {
      id: text(item.id, 80, 1), name: text(item.name, 40), description: text(item.description, 120), referencePrice: price(item.referencePrice), priceUnit: text(item.priceUnit, 10, 1),
      ...(item.durationMinutes === undefined ? {} : { durationMinutes: positive(item.durationMinutes, 1440) }),
      ...(item.inclusions === undefined ? {} : { inclusions: texts(item.inclusions, 20, 80) }),
      ...(item.supportsOnSite === undefined ? {} : { supportsOnSite: boolean(item.supportsOnSite) }),
      ...(item.maxPeople === undefined ? {} : { maxPeople: positive(item.maxPeople, 1000) }),
    }
  })
  const contactConsentAt = date(contacts.contactConsentAt)
  const contactUpdatedAt = date(contacts.contactUpdatedAt)
  return {
    serviceGenderScope: data.serviceGenderScope, displayName: text(data.displayName, 30), avatar: imageReference(data.avatar), bio: text(data.bio, 300), areaIds: texts(data.areaIds, 10, 80), styles: texts(data.styles, 10, 30), scenes: texts(data.scenes, 12, 30),
    referencePrice: price(data.referencePrice), services, serviceNotes: text(data.serviceNotes, 300),
    contacts: { wechatId: text(contacts.wechatId, 30), phone: text(contacts.phone, 20), showWechat: boolean(contacts.showWechat), showPhone: boolean(contacts.showPhone), ...(contactConsentAt ? { contactConsentAt } : {}), ...(contactUpdatedAt ? { contactUpdatedAt } : {}) },
  }
}

export function workInput(payload: unknown): WorkInput {
  const data = objectPayload(payload)
  const id = data.id === undefined ? undefined : text(data.id, 100, 1)
  return { ...(id ? { id } : {}), image: imageReference(data.image), title: text(data.title, 40), description: text(data.description, 300), tags: texts(data.tags, 8, 20), style: text(data.style, 30), scene: text(data.scene, 30), areaId: text(data.areaId, 80), referencePrice: price(data.referencePrice), rightsConfirmed: boolean(data.rightsConfirmed) }
}

export function validateSubmission(errors: string[]): void { if (errors.length) invalid(errors[0]) }

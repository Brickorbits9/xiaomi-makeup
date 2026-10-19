import type { PersonalProfileInput } from '@makeup-tool/contracts'
import { isGender } from './genderPolicy.js'

export interface PersonalProfileValidationOptions {
  /** The configured REST upload origin/base, never supplied by the request. */
  trustedUploadBaseUrl?: string
}

export const builtInPersonalAvatars = [
  '/static/avatars/cloud.svg',
  '/static/avatars/sage.svg',
  '/static/avatars/peach.svg',
  '/static/avatars/sun.svg',
] as const

const imageFilename = /^[a-zA-Z0-9][a-zA-Z0-9_-]*\.(?:jpe?g|png|webp)$/i
const unicodeLength = (value: string) => Array.from(value).length

/** Local temporary selections must be uploaded before real account persistence. */
export function isPersonalAvatarReference(value: string, options: PersonalProfileValidationOptions = {}): boolean {
  if (!value) return true
  if (value.length > 1000) return false
  if (builtInPersonalAvatars.some((avatar) => avatar === value)) return true
  if (value.startsWith('/uploads/')) return imageFilename.test(value.slice('/uploads/'.length))
  if (/^cloud:\/\/[a-zA-Z0-9][a-zA-Z0-9._-]*\/uploads\//.test(value)) {
    return imageFilename.test(value.slice(value.indexOf('/uploads/') + '/uploads/'.length))
  }
  if (!options.trustedUploadBaseUrl) return false
  const base = options.trustedUploadBaseUrl.replace(/\/+$/, '')
  try {
    const url = new URL(base)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return false
    const prefix = `${base}/uploads/`
    return value.startsWith(prefix) && imageFilename.test(value.slice(prefix.length))
  } catch { return false }
}

/** Shared text validation also works for the local demonstration's selected images. */
export function validatePersonalProfileText(input: Pick<PersonalProfileInput, 'nickname' | 'bio' | 'gender'>): string[] {
  const errors: string[] = []
  if (!isGender(input.gender)) errors.push('请选择本人性别（男 / 女），仅以本人填写为准')
  if (typeof input.nickname !== 'string' || unicodeLength(input.nickname.trim()) < 2 || unicodeLength(input.nickname.trim()) > 20) errors.push('昵称需为2至20个字')
  if (typeof input.bio !== 'string' || unicodeLength(input.bio.trim()) > 80) errors.push('个人简介不可超过80个字')
  return errors
}

/** Whitelist editable fields and trim text; identity and timestamps stay server-owned. */
export function normalizePersonalProfileInput(value: unknown, options: PersonalProfileValidationOptions = {}): PersonalProfileInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('个人资料格式不正确')
  const data = value as Record<string, unknown>
  if (typeof data.nickname !== 'string' || typeof data.bio !== 'string' || typeof data.avatar !== 'string') throw new Error('个人资料格式不正确')
  const input: PersonalProfileInput = { nickname: data.nickname.trim(), avatar: data.avatar.trim(), bio: data.bio.trim(), ...(isGender(data.gender) ? { gender: data.gender } : {}) }
  const errors = validatePersonalProfileText(input)
  if (errors.length) throw new Error(errors[0])
  if (!isPersonalAvatarReference(input.avatar, options)) throw new Error('请使用内置头像或先上传图片，再保存个人资料')
  return input
}

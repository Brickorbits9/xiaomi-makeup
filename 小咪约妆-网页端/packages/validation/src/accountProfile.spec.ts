import { describe, expect, it } from 'vitest'
import { builtInPersonalAvatars, isPersonalAvatarReference, normalizePersonalProfileInput, validatePersonalProfileText } from './accountProfile.js'

const input = { gender: 'female' as const, nickname: '小咪', avatar: '', bio: '喜欢自然妆和校园写真' }

describe('private personal profile input', () => {
  it('normalizes only editable fields and counts Unicode characters', () => {
    expect(normalizePersonalProfileInput({ ...input, nickname: '  小咪  ', bio: ' 简介 ', userId: 'someone-else', updatedAt: 'forged', role: 'ADMIN', phone: '13800000000' })).toEqual({ ...input, bio: '简介' })
    expect(normalizePersonalProfileInput({ ...input, nickname: '😀'.repeat(20), bio: '😀'.repeat(80) })).toMatchObject({ nickname: '😀'.repeat(20), bio: '😀'.repeat(80) })
    expect(() => normalizePersonalProfileInput({ ...input, nickname: '😀'.repeat(21) })).toThrow('昵称')
    expect(() => normalizePersonalProfileInput({ ...input, nickname: '😀' })).toThrow('昵称')
    expect(() => normalizePersonalProfileInput({ ...input, bio: '😀'.repeat(81) })).toThrow('个人简介')
    expect(validatePersonalProfileText({ gender: 'female', nickname: '  小咪  ', bio: '' })).toEqual([])
  })

  it('rejects missing or non-string required fields', () => {
    for (const invalid of [null, [], { ...input, nickname: undefined }, { ...input, bio: 123 }, { ...input, avatar: null }]) expect(() => normalizePersonalProfileInput(invalid)).toThrow('个人资料格式')
  })

  it.each(['', ...builtInPersonalAvatars, '/uploads/1760000000000-uuid.png', 'cloud://environment.bucket/uploads/1760000000000-image.jpg'])('accepts persistent supported avatar %s', (avatar) => {
    expect(normalizePersonalProfileInput({ ...input, avatar }).avatar).toBe(avatar)
  })

  it('accepts only the configured REST upload base for absolute image URLs', () => {
    const options = { trustedUploadBaseUrl: 'https://api.example.test' }
    expect(normalizePersonalProfileInput({ ...input, avatar: 'https://api.example.test/uploads/1760000000000-image.webp' }, options).avatar).toContain('/uploads/')
    expect(isPersonalAvatarReference('https://api.example.test/uploads/avatar.png')).toBe(false)
    for (const avatar of ['https://evil.test/uploads/avatar.png', 'https://api.example.test.evil.test/uploads/avatar.png', 'http://api.example.test/uploads/avatar.png', 'https://api.example.test@evil.test/uploads/avatar.png', 'https://api.example.test/path/../uploads/avatar.png']) expect(isPersonalAvatarReference(avatar, options)).toBe(false)
  })

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', '//evil.test/avatar.png', 'wxfile://tmp/avatar.png', 'https://tmp/avatar.png', '/static/avatars/unlisted.svg', '/static/demo/everyday-peach.jpg', '/uploads/../secret.png', '/uploads/%2e%2e-secret.png', '/uploads/avatar.png?x=1', '/uploads/avatar.png#fragment', '/uploads/avatar.svg', 'cloud://environment.bucket/private/avatar.jpg', 'cloud://environment.bucket/uploads/../avatar.jpg', 'cloud://environment.bucket/uploads/avatar.svg', 'cloud://environment.bucket/uploads/avatar.png?x=1'])('rejects unsafe or temporary avatar %s', (avatar) => {
    expect(() => normalizePersonalProfileInput({ ...input, avatar })).toThrow('先上传图片')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { AccountStatus, BookingStatus, CampaignStatus, ErrorCode, FeedbackReason, ReviewStatus, UserRole, type ApiResult, type ArtistProfile, type AuthSession, type AvailabilityBlock, type Booking, type Campaign, type ClientRecord, type FeedbackReport, type ManagedAccount, type PlatformNotification, type PublicCatalog, type SessionUser, type Work } from '@makeup-tool/contracts'
import { getLegalServiceStatus, getLegalDocument, bookingCalendarDate, toBookingInstant } from '@makeup-tool/validation'

const memory = vi.hoisted(() => {
  const collections = new Map<string, Map<string, Record<string, unknown>>>()
  const context = { openid: 'new-publisher', source: 'wx_client', uid: '', anonymous: false, phone: '', email: '', emailVerified: true as unknown, emailCamelVerified: undefined as unknown, emailConfirmedAt: undefined as string | null | undefined }
  const faults = { usageUnavailable: false, visitorWrite: false, beforeTransaction: undefined as (() => void) | undefined }
  let transactionTail = Promise.resolve()
  process.env.ADMIN_OPENIDS = 'test-admin'
  const records = (name: string) => { if (!collections.has(name)) collections.set(name, new Map()); return collections.get(name)! }
  const database = {
    collection(name: string) {
      let filter: Record<string, unknown> = {}, offset = 0, size = 100
      const orders: Array<{ field: string; direction: string }> = []
      const ref = {
        where(value: Record<string, unknown>) { filter = value; return ref },
        orderBy(field: string, direction: string) { orders.push({ field, direction }); return ref },
        skip(value: number) { offset = value; return ref }, limit(value: number) { size = value; return ref },
        async get() {
          const items = [...records(name).values()].filter((item) => Object.entries(filter).every(([key, value]) => item[key] === value))
          items.sort((a, b) => { for (const { field, direction } of orders) { const result = String(a[field] ?? '').localeCompare(String(b[field] ?? '')) * (direction === 'asc' ? 1 : -1); if (result) return result }; return 0 })
          return { data: structuredClone(items.slice(offset, offset + size)) }
        },
        doc(id: string) {
          return {
            async get() { if (name === 'assistantUsage' && faults.usageUnavailable) throw new Error('assistantUsage collection is unavailable'); const data = records(name).get(id); if (!data) throw new Error(`document with _id ${id} does not exist`); return { data: structuredClone(data) } },
            async set({ data }: { data: Record<string, unknown> }) { if (name === 'assistantUsage' && id.startsWith('visitor-') && faults.visitorWrite) throw new Error('quota write failed'); records(name).set(id, { ...structuredClone(data), _id: id }); return { data: {} } },
            async update({ data }: { data: Record<string, unknown> }) { const current = records(name).get(id); if (!current) throw new Error('document not exist'); records(name).set(id, { ...current, ...structuredClone(data) }); return { data: {} } },
            async remove() { records(name).delete(id); return { data: {} } },
          }
        },
        async add({ data }: { data: Record<string, unknown> }) { const id = `audit-${records(name).size}`; records(name).set(id, { ...structuredClone(data), _id: id }); return { data: { _id: id } } },
      }
      return ref
    },
    async runTransaction<T>(handler: (transaction: unknown) => Promise<T>) {
      const previous = transactionTail
      let release = () => {}
      transactionTail = new Promise<void>((resolve) => { release = resolve })
      await previous
      const hook = faults.beforeTransaction; faults.beforeTransaction = undefined; hook?.()
      const snapshot = structuredClone(collections)
      try { return await handler(database) }
      catch (error) { collections.clear(); for (const [name, items] of snapshot) collections.set(name, items); throw error }
      finally { release() }
    },
    command: { inc: (value: number) => value },
  }
  const phoneApi = vi.fn(async ({ code }: { code: string }) => { if (code !== 'test-phone') throw new Error('invalid code'); const suffix = Array.from(context.openid).reduce((value, char) => (value * 31 + char.charCodeAt(0)) % 100000000, 0); return { phoneInfo: { purePhoneNumber: `138${String(suffix).padStart(8, '0')}`, countryCode: '86', watermark: { appid: 'test-app' } } } })
  const messageApi = vi.fn(async () => ({ errCode: 0 }))
  return { collections, context, faults, records, database, phoneApi, messageApi }
})

vi.mock('@cloudbase/node-sdk', () => ({ default: { SYMBOL_CURRENT_ENV: 'test', init: () => ({ auth: () => ({ getUserInfo: () => ({ uid: memory.context.uid, isAnonymous: memory.context.anonymous }), queryUserInfo: async ({ platform, platformId }: { platform: string; platformId: string }) => ({ userInfo: platform === 'EMAIL' ? { uid: platformId === memory.context.email ? memory.context.uid : 'unrelated-uid', email: platformId, email_verified: memory.context.emailVerified, emailVerified: memory.context.emailCamelVerified, email_confirmed_at: memory.context.emailConfirmedAt } : { uid: platformId.replace(/^\+86/, '') === memory.context.phone ? memory.context.uid : 'unrelated-uid' } }) }), uploadFile: async () => ({ fileID: `cloud://test.bucket/uploads/test-${memory.records('mediaAssets').size}.png` }), getTempFileURL: async ({ fileList }: { fileList: Array<{ fileID: string }> }) => ({ fileList: fileList.map(({fileID}) => ({ fileID, tempFileURL: 'https://signed.example.test/image.png' })) }) }) } }))

vi.mock('wx-server-sdk', () => ({ default: { DYNAMIC_CURRENT_ENV: 'test', init: vi.fn(), database: () => memory.database, getWXContext: () => ({ OPENID: memory.context.openid, APPID: 'test-app', SOURCE: memory.context.source }), openapi: { phonenumber: { getPhoneNumber: memory.phoneApi }, subscribeMessage: { send: memory.messageApi } } } }))

import { main as legalMain } from '../functions/legal/index'
import { main as auth } from '../functions/auth/index'
import { sessionUser } from './runtime'
import type { CloudUser } from './runtime'
import { main as publisher } from '../functions/publisher/index'
import { main as publicCatalog } from '../functions/public/index'
import { main as admin } from '../functions/admin/index'
import { main as feedback } from '../functions/feedback/index'
import { main as assistant } from '../functions/assistant/index'
import { assistantDailyLimits, reserveAssistantUsage } from './assistantUsage'
import { main as bookingMain } from '../functions/booking/index'
import { main as calendar } from '../functions/calendar/index'
import { main as customer } from '../functions/customer/index'
import { main as notification } from '../functions/notification/index'
import { main as favorites } from '../functions/favorites/index'
import { main as analyticsMain } from '../functions/analytics/index'
import { main as operations } from '../functions/operations/index'
import { main as reminder } from '../functions/reminder/index'
import { runReminders } from './reminders'
import { decodeImage } from './media'

describe('CloudBase browser verified identities', () => {
  function webIdentity(uid = 'web-identity-a', phone = '13800000009', anonymous = false) {
    memory.context.openid = ''; memory.context.uid = uid; memory.context.phone = phone; memory.context.anonymous = anonymous
  }
  it('uses the authenticated platform UID and verifies PHONE identity before registration', async () => {
    webIdentity()
    const result = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER, uid: 'forged-admin', openid: 'test-admin', phoneBoundAt: 'forged', status: AccountStatus.ACTIVE })
    expect(result.user.role).toBe(UserRole.CONSUMER)
    expect(result.user.phoneBound).toBe(true)
    expect(result.user.wechatBound).toBe(false)
    const stored = memory.records('users').get(result.user.id)!
    expect(stored.cloudbaseUid).toBe('web-identity-a')
    expect(stored.openid).toBe('web:web-identity-a')
    expect(stored.phoneBoundAt).not.toBe('forged')
    expect(await call<SessionUser>(auth, 'me')).toMatchObject({ id: result.user.id, role: UserRole.CONSUMER })
    expect(await call<SessionUser>(auth, 'switchRole', { role: UserRole.PUBLISHER })).toMatchObject({ role: UserRole.PUBLISHER })
  })
  it('does not grant permissions to anonymous callers, forged UIDs or an unverified phone', async () => {
    webIdentity('anonymous', '13800000009', true)
    expect((await failure(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })).code).toBe(ErrorCode.AUTH_REQUIRED)
    webIdentity()
    expect((await failure(auth, 'webLogin', { phone: '13900000000', uid: 'test-admin', role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await failure(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.ADMIN })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(auth, 'me', { uid: 'test-admin', phone: '13800000001' })).code).toBe(ErrorCode.AUTH_REQUIRED)
  })
  it('grants admin only after a private phone allowlist matches the verified platform phone', async () => {
    process.env.ADMIN_PHONES = '13800000009'
    webIdentity()
    const result = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.PUBLISHER })
    expect(result.user.role).toBe(UserRole.ADMIN)
    memory.context.phone = '13900000000'
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('links a verified old WeChat phone without replacing the original user ID or relations', async () => {
    webIdentity('new-web-uid', '13800000001')
    memory.records('bookings').set('preserved-booking', { id: 'preserved-booking', consumerId: 'admin-user' })
    memory.records('favorites').set('preserved-favorite', { id: 'preserved-favorite', userId: 'admin-user', workId: 'old-work' })
    const result = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    expect(result.user.id).toBe('admin-user')
    expect(result.user.wechatBound).toBe(true)
    expect(memory.records('users').get('admin-user')!.openid).toBe('test-admin')
    expect(memory.records('bookings').get('preserved-booking')!.consumerId).toBe(result.user.id)
    expect(memory.records('favorites').get('preserved-favorite')!.userId).toBe(result.user.id)
    expect(memory.records('users').size).toBe(1)
  })
  it('preserves disabled accounts and rejects duplicate legacy phones rather than silently merging', async () => {
    webIdentity('web-link', '13800000001')
    memory.records('users').get('admin-user')!.status = AccountStatus.DISABLED
    expect((await failure(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.records('users').get('admin-user')!.status = AccountStatus.ACTIVE
    memory.records('users').set('duplicate', { ...memory.records('users').get('admin-user'), id: 'duplicate', _id: 'duplicate', openid: 'other-wechat' })
    expect((await failure(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('webIdentityBindings').size).toBe(0)
  })
  it('creates distinct technical openids compatible with the existing unique index', async () => {
    webIdentity('identity-one', '13800000009')
    const first = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    webIdentity('identity-two', '13800000008')
    const second = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    expect(memory.records('users').get(first.user.id)!.openid).not.toBe(memory.records('users').get(second.user.id)!.openid)
    expect((await failure(auth, 'uploadImage', { base64: Buffer.from('<svg onload="alert(1)">').toString('base64') })).code).toBe(ErrorCode.VALIDATION_ERROR)
  })
  it('only resolves an owner or approved public image, and rejects executable upload bytes', async () => {
    webIdentity()
    const owner = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    const fileID = 'cloud://test.bucket/uploads/private.png'
    const mediaId = createHash('sha256').update(fileID).digest('hex')
    memory.records('mediaAssets').set(mediaId, { fileID, ownerId: owner.user.id })
    expect(await call(auth, 'resolveImages', { fileIDs: [fileID] })).toEqual({ [fileID]: 'https://signed.example.test/image.png' })
    webIdentity('other-browser', '13800000008', true)
    expect(await call(auth, 'resolveImages', { fileIDs: [fileID], userId: owner.user.id, role: UserRole.ADMIN })).toEqual({})
    await expect(reserveAssistantUsage()).rejects.toThrow('注册登录')
    memory.context.anonymous = false
    await call(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    expect((await failure(auth, 'saveProfile', { gender: 'female', nickname: '我的昵称', bio: '', avatar: fileID })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.openid = 'normal-wechat'; memory.context.uid = ''
    await call(auth, 'login', { role: UserRole.CONSUMER })
    await call(auth, 'bindPhone', { code: 'test-phone' })
    expect((await failure(auth, 'saveProfile', { gender: 'female', nickname: '微信用户', bio: '', avatar: fileID })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(await call(auth, 'resolveImages', { fileIDs: [fileID] })).toEqual({})
    memory.context.openid = 'test-admin'
    expect(await call(auth, 'resolveImages', { fileIDs: ['cloud://foreign.bucket/uploads/private.png'] })).toEqual({})
    expect(() => decodeImage({ base64: Buffer.from('<script>alert(1)</script>').toString('base64') })).toThrow()
  })
  it('rebinds an OTP-verified new phone under the same UID while retaining profile, bookings and favorites', async () => {
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.PUBLISHER })
    memory.records('users').get(original.user.id)!.personalProfile = { gender: 'female', nickname: '原资料', avatar: '', bio: '', updatedAt: new Date().toISOString() }
    memory.records('bookings').set('saved-booking', { id: 'saved-booking', publisherUserId: original.user.id })
    memory.records('favoriteLists').set(original.user.id, { userId: original.user.id, ids: ['old-work'] })
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008', userId: 'foreign-user' })
    // Submitting a new phone is insufficient until the platform OTP updates PHONE.
    expect((await failure(auth, 'rebindWebPhone', { phone: '13800000008', ...change })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.phone = '13800000008'
    const updated = await call<SessionUser>(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change, userId: 'foreign-user', role: UserRole.ADMIN })
    expect(updated).toMatchObject({ id: original.user.id, role: UserRole.PUBLISHER, phoneMasked: '138****0008', personalProfile: { gender: 'female', nickname: '原资料' } })
    expect(memory.records('phoneBindings').has(createHash('sha256').update('13800000009').digest('hex'))).toBe(false)
    expect(memory.records('phoneBindings').get(createHash('sha256').update('13800000008').digest('hex'))!.userId).toBe(original.user.id)
    expect(memory.records('bookings').get('saved-booking')!.publisherUserId).toBe(original.user.id)
    expect(memory.records('favoriteLists').get(original.user.id)!.ids).toEqual(['old-work'])
    expect(await call<SessionUser>(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change })).toMatchObject({ id: original.user.id })
    expect(await call<SessionUser>(auth, 'me')).toMatchObject({ id: original.user.id })
  })
  it('rejects another UID, forged challenges and phones already bound to an existing account', async () => {
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    expect((await failure(auth, 'prepareWebPhoneChange', { phone: '13800000001' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008' })
    memory.context.phone = '13800000008'
    expect((await failure(auth, 'rebindWebPhone', { phone: memory.context.phone, challenge: 'a'.repeat(64) })).code).toBe(ErrorCode.PERMISSION_DENIED)
    webIdentity('attacker-uid', '13800000008')
    expect((await failure(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change, uid: 'web-identity-a', userId: original.user.id })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(original.user.id)!.phone).toBe('13800000009')
  })
  it('checks phone conflicts again within the final transaction and does not release the original binding on failure', async () => {
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008' })
    memory.records('phoneBindings').set(createHash('sha256').update('13800000008').digest('hex'), { userId: 'racing-account' })
    memory.context.phone = '13800000008'
    expect((await failure(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(original.user.id)!.phone).toBe('13800000009')
    expect(memory.records('phoneBindings').get(createHash('sha256').update('13800000009').digest('hex'))!.userId).toBe(original.user.id)
  })
  it('revokes an administrator phone privilege immediately when the verified phone changes', async () => {
    process.env.ADMIN_PHONES = '13800000009'
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.PUBLISHER })
    expect(original.user.role).toBe(UserRole.ADMIN)
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008' })
    memory.context.phone = '13800000008'
    // Before database finalization, the old verified phone no longer matches.
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
    const updated = await call<SessionUser>(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change, role: UserRole.ADMIN })
    expect(updated.role).toBe(UserRole.CONSUMER)
    expect((await failure(admin, 'listWorks', { role: UserRole.ADMIN })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.CONSUMER)
  })
  it('does not let an old phone login or a changed PHONE directory recover the previous account', async () => {
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008' })
    memory.context.phone = '13800000008'
    await call(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change })
    expect((await failure(auth, 'webLogin', { phone: '13800000009', role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    // The released old phone may later be verified by a different CloudBase UID.
    webIdentity('new-owner-of-old-phone', '13800000009')
    expect((await failure(auth, 'me', { userId: original.user.id })).code).toBe(ErrorCode.AUTH_REQUIRED)
    const newOwner = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    expect(newOwner.user.id).not.toBe(original.user.id)
    expect(memory.records('users').get(original.user.id)!.phone).toBe('13800000008')
  })
  it('recovers an interrupted platform phone change only for its original UID and approved target phone', async () => {
    webIdentity()
    const original = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000008' })
    const pending = [...memory.records('webPhoneChanges').values()][0]!
    pending.expiresAt = '2020-01-01T00:00:00.000Z'
    memory.context.phone = '13800000008'
    expect((await failure(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const recovered = await call<AuthSession>(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.PUBLISHER })
    expect(recovered.user).toMatchObject({ id: original.user.id, role: UserRole.PUBLISHER, phoneMasked: '138****0008' })
    expect(memory.records('users').size).toBe(2)
    expect(pending.userId).toBe(original.user.id)
  })
})

describe('CloudBase verified email release', () => {
  function emailIdentity(uid: string, email: string) {
    memory.context.openid = ''; memory.context.uid = uid; memory.context.email = email; memory.context.phone = ''; memory.context.anonymous = false; memory.context.emailVerified = true
  }
  async function emailLogin(uid: string, email: string, role = UserRole.CONSUMER) {
    emailIdentity(uid, email)
    const session = await call<AuthSession>(auth, 'webLogin', { method: 'email', email, role }); await call(auth, 'saveProfile', { gender: 'female', nickname: '邮箱测试用户', avatar: '', bio: '' }); return session
  }
  it('requires positive platform confirmation or an explicitly attested OTP-only environment, never a client assertion', async () => {
    emailIdentity('email-uid', 'verified@example.com')
    memory.context.anonymous = true
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER, emailBound: true })).code).toBe(ErrorCode.AUTH_REQUIRED)
    memory.context.anonymous = false; memory.context.emailVerified = undefined
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER, WEB_EMAIL_OTP_ONLY_CONFIRMED: true, email_confirmed_at: new Date().toISOString() })).code).toBe(ErrorCode.PERMISSION_DENIED)
    process.env.WEB_EMAIL_OTP_ONLY_CONFIRMED = 'true'
    memory.context.emailVerified = false
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.emailVerified = undefined
    const attested = await call<AuthSession>(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })
    expect(attested.user).toMatchObject({ emailBound: true, phoneBound: false })
    expect(attested.user).not.toHaveProperty('email')
  })
  it('never maps an asserted old phone, forged email or UID into an email account', async () => {
    emailIdentity('actual-email-uid', 'new@example.com')
    expect((await failure(auth, 'webLogin', { method: 'email', email: 'owner@example.com', role: UserRole.CONSUMER, uid: 'administrator' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const session = await call<AuthSession>(auth, 'webLogin', { method: 'email', email: '  NEW@EXAMPLE.COM  ', role: UserRole.CONSUMER, phone: '13800000001', phoneBoundAt: new Date().toISOString(), uid: 'test-admin', roleHint: UserRole.ADMIN })
    expect(session.user.id).not.toBe('admin-user')
    expect(session.user).toMatchObject({ role: UserRole.CONSUMER, emailBound: true, emailMasked: 'ne***@example.com', phoneBound: false, wechatBound: false })
    expect(memory.records('users').get(session.user.id)!.cloudbaseUid).toBe('actual-email-uid')
    expect(memory.records('users').get(session.user.id)!.phone).toBeUndefined()
    expect((await failure(operations, 'accounts', { uid: 'test-admin' })).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('accepts a valid server confirmation timestamp and rejects null or future timestamps even with the private override', async () => {
    emailIdentity('timestamp-email', 'time@example.com')
    memory.context.emailVerified = undefined
    memory.context.emailConfirmedAt = '2026-01-01T00:00:00.000Z'
    expect((await call<AuthSession>(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).user.emailBound).toBe(true)
    process.env.WEB_EMAIL_OTP_ONLY_CONFIRMED = 'true'
    memory.context.emailConfirmedAt = null
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.emailConfirmedAt = '2099-01-01T00:00:00.000Z'
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.emailConfirmedAt = '1970-01-01T00:00:00.000Z'
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it.each(['emailVerified', 'emailCamelVerified'] as const)('rejects null, string and numeric confirmation values in %s even with OTP-only override and a positive timestamp', async (field) => {
    emailIdentity('invalid-marker', 'invalid@example.com')
    process.env.WEB_EMAIL_OTP_ONLY_CONFIRMED = 'true'
    memory.context.emailVerified = undefined; memory.context.emailCamelVerified = undefined
    memory.context.emailConfirmedAt = '2026-01-01T00:00:00.000Z'
    for (const invalid of [null, 'false', 0]) {
      memory.context[field] = invalid
      expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    }
    expect(memory.records('emailBindings').size).toBe(0)
  })
  it('rechecks the EMAIL directory on private calls and rejects disabled or reassigned identities', async () => {
    const session = await emailLogin('email-owner', 'owner@example.com')
    expect(await call<SessionUser>(auth, 'me')).toMatchObject({ id: session.user.id, emailBound: true })
    memory.context.email = 'changed@example.com'
    expect((await failure(auth, 'me', { email: 'owner@example.com', emailBound: true })).code).toBe(ErrorCode.PERMISSION_DENIED)
    emailIdentity('different-uid', 'owner@example.com')
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    emailIdentity('email-owner', 'owner@example.com')
    memory.records('users').get(session.user.id)!.status = AccountStatus.DISABLED
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('isolates administrators by the private verified email UID list and revokes a removed grant', async () => {
    process.env.ADMIN_WEB_UIDS = 'actual-admin-uid'
    const normal = await emailLogin('normal-uid', 'normal@example.com')
    memory.records('users').get(normal.user.id)!.role = UserRole.ADMIN
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.CONSUMER)
    expect((await failure(operations, 'accounts', { uid: 'actual-admin-uid', role: UserRole.ADMIN })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const adminSession = await emailLogin('actual-admin-uid', 'admin@example.com', UserRole.PUBLISHER)
    expect(adminSession.user).toMatchObject({ role: UserRole.ADMIN, emailBound: true, phoneBound: false })
    expect(await call<ManagedAccount[]>(operations, 'accounts')).toEqual(expect.any(Array))
    process.env.ADMIN_WEB_UIDS = ''
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('binds the first verified phone to an email account under the original UID without losing identity or favorites', async () => {
    const session = await emailLogin('email-and-phone', 'both@example.com', UserRole.PUBLISHER)
    memory.records('favoriteLists').set(session.user.id, { userId: session.user.id, workIds: ['preserved'] })
    const change = await call<{ challenge: string }>(auth, 'prepareWebPhoneChange', { phone: '13800000009' })
    const pending = [...memory.records('webPhoneChanges').values()][0]!
    expect(pending.previousPhone).toBe('')
    memory.context.phone = '13800000009'
    const updated = await call<SessionUser>(auth, 'rebindWebPhone', { phone: memory.context.phone, ...change })
    expect(updated).toMatchObject({ id: session.user.id, role: UserRole.PUBLISHER, emailBound: true, phoneBound: true })
    expect(memory.records('favoriteLists').get(session.user.id)!.workIds).toEqual(['preserved'])
    expect(memory.records('phoneBindings').has(createHash('sha256').update('').digest('hex'))).toBe(false)
    expect(await call<SessionUser>(auth, 'me')).toMatchObject({ id: session.user.id, emailBound: true, phoneBound: true })
    memory.context.email = 'changed@example.com'
    expect((await failure(auth, 'webLogin', { phone: memory.context.phone, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('does not turn a linked WeChat login into a browser UID administrator', async () => {
    memory.context.openid = 'old-linked-wechat'
    await call(auth, 'login', { role: UserRole.CONSUMER })
    await call(auth, 'bindPhone', { code: 'test-phone' })
    const oldAccount = [...memory.records('users').values()].find((user) => user.openid === 'old-linked-wechat')!
    const phone = oldAccount.phone as string
    emailIdentity('browser-admin-uid', 'linked@example.com')
    memory.context.phone = phone
    await call(auth, 'webLogin', { phone, role: UserRole.CONSUMER })
    process.env.ADMIN_WEB_UIDS = 'browser-admin-uid'
    const browser = await call<AuthSession>(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })
    expect(browser.user).toMatchObject({ id: oldAccount.id, role: UserRole.ADMIN })
    memory.context.openid = 'old-linked-wechat'; memory.context.uid = ''
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.CONSUMER)
    expect((await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })).user.role).toBe(UserRole.CONSUMER)
    expect((await call<SessionUser>(auth, 'saveProfile', { gender: 'female', nickname: '原微信身份', avatar: '', bio: '' })).role).toBe(UserRole.CONSUMER)
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.openid = ''; memory.context.uid = 'browser-admin-uid'
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.ADMIN)
  })
  it('uses transaction mappings to deduplicate concurrent registration and reject a racing email claim', async () => {
    emailIdentity('concurrent-email', 'race@example.com')
    const results = await Promise.all(Array.from({ length: 6 }, () => call<AuthSession>(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })))
    expect(new Set(results.map((value) => value.user.id)).size).toBe(1)
    expect(memory.records('emailBindings').size).toBe(1)
    expect(memory.records('users').size).toBe(2)
    emailIdentity('other-email', 'other@example.com')
    memory.faults.beforeTransaction = () => { memory.records('emailBindings').set(createHash('sha256').update(memory.context.email).digest('hex'), { userId: 'racing-user', uid: 'racing-uid' }) }
    expect((await failure(auth, 'webLogin', { method: 'email', email: memory.context.email, role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').size).toBe(2)
  })
  it('runs upload, publishing, review, booking, acceptance, calendar, consented archive, favorites, campaigns and statistics without a phone', async () => {
    process.env.ADMIN_WEB_UIDS = 'email-admin'
    process.env.ANALYTICS_HASH_SECRET = 'test-private-analytics-secret-at-least-32-chars'
    const artist = await emailLogin('email-artist', 'artist@example.com', UserRole.PUBLISHER)
    expect(artist.user.phoneBound).toBe(false)
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+A8F0AAAAASUVORK5CYII='
    const avatar = await call<{ fileID: string }>(auth, 'uploadImage', { base64: png })
    const profile = await call<ArtistProfile>(publisher, 'saveProfile', { ...profileForm(), avatar: avatar.fileID })
    await call(publisher, 'submitProfile')
    const image = await call<{ fileID: string }>(auth, 'uploadImage', { base64: png })
    const work = await call<Work>(publisher, 'saveWork', { ...workForm(), image: image.fileID })
    await call(publisher, 'submitWork', { id: work.id })
    const manager = await emailLogin('email-admin', 'admin@example.com')
    expect(manager.user).toMatchObject({ role: UserRole.ADMIN, phoneBound: false, emailBound: true })
    await call(admin, 'moderate', { target: 'profiles', id: profile.id, status: ReviewStatus.APPROVED, reason: '邮箱试运行资料审核通过' })
    await call(admin, 'moderate', { target: 'works', id: work.id, status: ReviewStatus.APPROVED, reason: '邮箱试运行作品审核通过' })
    const consumer = await emailLogin('email-consumer', 'consumer@example.com')
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).works.some((item) => item.id === work.id)).toBe(true)
    await call(favorites, 'set', { id: work.id, selected: true, userId: manager.user.id })
    expect(await call<string[]>(favorites, 'list')).toEqual([work.id])
    expect((await failure(operations, 'accounts', { uid: 'email-admin', role: UserRole.ADMIN })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const item = await call<Booking>(bookingMain, 'create', { ...bookingForm(profile.id), contactEmail: 'forged@example.com', contactPhone: '13800000000' })
    expect(item).toMatchObject({ consumerId: consumer.user.id, contactPhone: '', contactEmail: 'consumer@example.com', status: BookingStatus.REQUESTED })
    emailIdentity('email-artist', 'artist@example.com')
    await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    const booked = await call<AvailabilityBlock[]>(calendar, 'list', { artistId: profile.id })
    expect(booked.some((entry) => entry.startAt === item.startAt && entry.endAt === item.endAt && entry.note === '已预约')).toBe(true)
    expect(JSON.stringify(booked)).not.toContain(item.id)
    expect(JSON.stringify(booked)).not.toContain('consumer@example.com')
    const blockInput = bookingForm(profile.id, 14)
    await call(calendar, 'create', { startAt: blockInput.startAt, endAt: blockInput.endAt, note: '邮箱用户安排' })
    const archived = await call<ClientRecord>(customer, 'save', { sourceBookingId: item.id, name: item.consumerName, phone: '', wechatId: '', preferences: '自然妆', preparationNotes: '提前准备', consentConfirmed: true })
    expect(archived.publisherUserId).toBe(artist.user.id)
    expect((await call<PlatformNotification[]>(notification, 'list')).length).toBeGreaterThan(0)
    await reserveAssistantUsage()
    emailIdentity('email-admin', 'admin@example.com')
    const campaign = await call<Campaign>(operations, 'saveCampaign', { title: '邮箱试运行妆造活动', areaId: 'sysu-zhuhai', scene: '写真拍摄', date: bookingCalendarDate(item.startAt), people: 10, budgetPerPerson: 300, description: '管理团队协调毕业妆造，提前确认安排。', sponsorName: '', isSponsored: false, status: CampaignStatus.PUBLISHED, assignedArtistIds: [profile.id] })
    expect(campaign.assignedArtistIds).toEqual([profile.id])
    expect(await call<string[]>(favorites, 'list')).toEqual([])
    const accounts = await call<ManagedAccount[]>(operations, 'accounts')
    expect(accounts.find((entry) => entry.id === artist.user.id)!.riskLabels).not.toContain('未验证账号')
    expect(await call(analyticsMain, 'summary', { days: 7 })).toMatchObject({ configured: true })
    const metrics = [...memory.collections.entries()].filter(([name]) => name.startsWith('analytics')).flatMap(([, values]) => [...values.values()])
    expect(JSON.stringify(metrics)).not.toContain('@example.com')
    emailIdentity('email-artist', 'artist@example.com')
    expect((await call<PlatformNotification[]>(notification, 'list')).some((entry) => entry.campaignId === campaign.id)).toBe(true)
    expect((await failure(analyticsMain, 'summary', { days: 7 })).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
})

type Main = (event: { action: string; payload: unknown }, context: { requestId: string }) => Promise<ApiResult<unknown>>
function legalFixturePayload(main: Main, action: string, value: unknown): unknown
{
  if (!value || typeof value !== 'object') return value
  const payload = value as Record<string, unknown>
  const scene = main === bookingMain && (action === 'create' || action === 'update' && payload.status === 'CONFIRMED') ? 'BOOKING_SERVICE' : main === assistant && payload.useAi === true ? 'STYLE_AI_SUMMARY' : undefined
  if (!scene || payload.consentReceiptId) return payload
  return { ...payload, consentReceiptId: consentFixture(scene) }
}
function consentFixture(scene: 'BOOKING_SERVICE' | 'STYLE_AI_SUMMARY' | 'FACE_LOCAL_ANALYSIS' = 'BOOKING_SERVICE')
{
  const document = getLegalDocument(scene)
  const user = [...memory.records('users').values()].find(item => memory.context.openid ? item.openid === memory.context.openid : item.cloudbaseUid === memory.context.uid)
  const id = `fixture-consent-${memory.records('legalConsents').size}`
  memory.records('legalConsents').set(id, { id, scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: getLegalServiceStatus(process.env).serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat', subjectId: user?.id || 'unregistered-fixture', subjectType: 'account', acceptedAt: new Date().toISOString(), recordMode: 'server', operatorName: '测试运营主体', contact: 'test@example.test', ...(scene === 'STYLE_AI_SUMMARY' ? { aiProviderName: 'DeepSeek', aiProviderContact: 'privacy@deepseek.com', aiDataRegion: 'CN' } : {}) })
  return id
}
async function call<T>(main: Main, action: string, payload: unknown = {}): Promise<T> {
  payload = legalFixturePayload(main, action, payload)
  const result = await main({ action, payload }, { requestId: 'test-request' })
  expect(result.ok, result.ok ? undefined : result.error.message).toBe(true)
  if (!result.ok) throw new Error(result.error.message)
  return result.data as T
}
async function failure(main: Main, action: string, payload: unknown = {}) {
  payload = legalFixturePayload(main, action, payload)
  const result = await main({ action, payload }, { requestId: 'test-request' })
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected failure')
  return result.error
}
async function loginPublisher() { const session = await call<AuthSession>(auth, 'loginPublisher'); await call(auth, 'bindPhone', { code: 'test-phone' }); await call(auth, 'saveProfile', { gender: 'female', nickname: '测试化妆师', avatar: '', bio: '' }); return session }
function uploadedFixture(name: string): string {
  const owner = [...memory.records('users').values()].find((user) => user.openid === memory.context.openid)
  const fileID = `cloud://test.bucket/uploads/${memory.context.openid.replace(/[^a-zA-Z0-9-]/g, '-')}-${name}.png`
  // Model a completed authenticated upload, rather than treating an arbitrary
  // cloud:// string as evidence of ownership in the business fixtures.
  if (owner) memory.records('mediaAssets').set(createHash('sha256').update(fileID).digest('hex'), { fileID, ownerId: owner.id })
  return fileID
}
const profileForm = () => ({ serviceGenderScope: 'all', displayName: '测试妆造', avatar: uploadedFixture('avatar'), bio: '服务校园写真与社团演出的测试资料。', areaIds: ['sysu-zhuhai'], styles: ['写真妆'], scenes: ['写真拍摄'], referencePrice: 300, services: [{ id: 'service', name: '写真妆', description: '妆面与简单发型', referencePrice: 300, priceUnit: '次', durationMinutes: 60, inclusions: ['简单发型'], supportsOnSite: true, maxPeople: 3 }], serviceNotes: '', contacts: { wechatId: 'consented_wechat', phone: '13800000001', showWechat: true, showPhone: false, contactConsentAt: '2026-10-08T01:00:00.000Z' } })
const workForm = () => ({ image: uploadedFixture('work'), title: '清透写真妆', description: '测试用清透写真妆，包含简单发型。', tags: ['自然'], style: '写真妆', scene: '写真拍摄', areaId: 'sysu-zhuhai', referencePrice: 300, rightsConfirmed: true })

beforeEach(() => {
  process.env.LEGAL_OPERATOR_NAME = '测试运营主体'
  process.env.LEGAL_CONTACT = 'test@example.test'
  process.env.LEGAL_AI_PROVIDER_NAME = 'DeepSeek'
  process.env.LEGAL_AI_PROVIDER_CONTACT = 'privacy@deepseek.com'
  process.env.LEGAL_AI_DATA_REGION = 'CN'
  process.env.AI_API_BASE_URL = 'https://api.deepseek.com'
  process.env.CLOUDBASE_ENV_ID = 'test'
  process.env.ADMIN_PHONES = ''
  process.env.ADMIN_WEB_UIDS = ''
  process.env.WEB_EMAIL_OTP_ONLY_CONFIRMED = ''
  process.env.ANALYTICS_HASH_SECRET = ''
  process.env.ADMIN_OPENIDS = 'test-admin'
  memory.collections.clear(); memory.context.openid = 'new-publisher'; memory.context.source = 'wx_client'; memory.context.uid = ''; memory.context.anonymous = false; memory.context.phone = ''; memory.context.email = ''; memory.context.emailVerified = true; memory.context.emailCamelVerified = undefined; memory.context.emailConfirmedAt = undefined; memory.faults.usageUnavailable = false; memory.faults.visitorWrite = false; memory.faults.beforeTransaction = undefined; memory.phoneApi.mockClear(); memory.messageApi.mockClear()
  memory.records('appConfig').set('main', { _id: 'main', id: 'main', defaultAreaId: 'sysu-zhuhai', areas: [{ id: 'sysu-zhuhai', name: '广州中大珠海', shortName: '中大珠海', city: '广州', enabled: true }], styleTags: ['写真妆'], sceneTags: ['写真拍摄'], priceRanges: [], supportNotice: '', updatedAt: '2026-10-08T00:00:00.000Z' })
  memory.records('users').set('admin-user', { _id: 'admin-user', id: 'admin-user', openid: 'test-admin', role: UserRole.ADMIN, status: AccountStatus.ACTIVE, phone: '13800000001', phoneBoundAt: '2026-10-08T00:00:00.000Z', createdAt: '2026-10-08T00:00:00.000Z' })
})

describe('CloudBase private personal identity', () => {
  const personalInput = { gender: 'female', nickname: '小咪', avatar: '/static/avatars/sage.svg', bio: '喜欢自然妆和校园写真' }

  it.each([UserRole.CONSUMER, UserRole.PUBLISHER, UserRole.ADMIN])('persists only the phone-bound %s account owner identity and returns it on login/me', async (role) => {
    const { user: artist, profile } = await artistFixture()
    const businessBefore = structuredClone(memory.records('artistProfiles').get(profile.id))
    let owner = artist
    if (role === UserRole.CONSUMER) owner = (await consumerFixture()).user
    if (role === UserRole.ADMIN) {
      memory.context.openid = 'test-admin'
      owner = await call<SessionUser>(auth, 'me')
    }
    const result = await call<SessionUser>(auth, 'saveProfile', { ...personalInput, id: 'foreign-user', userId: 'foreign-user', openid: 'forged-openid', phone: '13900000000', role: UserRole.ADMIN, status: AccountStatus.DISABLED, updatedAt: 'forged', personalProfile: { gender: 'female', nickname: '伪造' } })
    expect(result).toMatchObject({ id: owner.id, role, personalProfile: { ...personalInput, updatedAt: expect.any(String) } })
    expect(result).not.toHaveProperty('openid'); expect(result).not.toHaveProperty('phone')
    const stored = memory.records('users').get(owner.id)!
    expect(stored.personalProfile).toEqual(result.personalProfile)
    expect(stored.openid).not.toBe('forged-openid'); expect(stored.phone).not.toBe('13900000000')
    expect(stored.status).toBe(AccountStatus.ACTIVE)
    expect(memory.records('users').has('foreign-user')).toBe(false)
    expect(memory.records('artistProfiles').get(profile.id)).toEqual(businessBefore)
    expect((await call<SessionUser>(auth, 'me')).personalProfile).toEqual(result.personalProfile)
    expect((await call<AuthSession>(auth, 'login', { role })).user.personalProfile).toEqual(result.personalProfile)
    expect(sessionUser(stored as unknown as CloudUser)).not.toHaveProperty('personalProfile')
    memory.context.openid = 'test-admin'
    expect((await call<ManagedAccount[]>(operations, 'accounts')).some((item) => 'personalProfile' in item)).toBe(false)
  })

  it('rejects missing login, unbound phones and unsafe avatars before writing any identity', async () => {
    memory.context.openid = 'no-account'
    expect((await failure(auth, 'saveProfile', personalInput)).code).toBe(ErrorCode.AUTH_REQUIRED)
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
    expect((await failure(auth, 'saveProfile', personalInput)).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(user.id)).not.toHaveProperty('personalProfile')
    await call(auth, 'bindPhone', { code: 'test-phone' })
    for (const input of [{ ...personalInput, nickname: '咪' }, { ...personalInput, bio: '字'.repeat(81) }, { ...personalInput, avatar: 'javascript:alert(1)' }, { ...personalInput, avatar: 'https://evil.test/uploads/avatar.jpg' }, { ...personalInput, avatar: 'cloud://test/private/avatar.png' }, { ...personalInput, avatar: 'wxfile://tmp/avatar.jpg' }]) expect((await failure(auth, 'saveProfile', input)).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect(memory.records('users').get(user.id)).not.toHaveProperty('personalProfile')
    const avatar = uploadedFixture('personal-photo')
    expect((await call<SessionUser>(auth, 'saveProfile', { ...personalInput, avatar })).personalProfile?.avatar).toBe(avatar)
  })

  it.each([AccountStatus.DISABLED, 'FROZEN', 'DEACTIVATED'])('blocks %s account writes and reads', async (status) => {
    const { user: owner } = await consumerFixture()
    memory.records('users').get(owner.id)!.status = status
    expect((await failure(auth, 'saveProfile', personalInput)).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await failure(auth, 'me')).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(owner.id)?.personalProfile).toMatchObject({ nickname: '测试消费者', gender: 'female' })
  })

  it('checks account activity and verified phone again inside the save transaction', async () => {
    const { user: owner } = await consumerFixture()
    expect(memory.records('users').has(owner.id)).toBe(true)
    memory.faults.beforeTransaction = () => { memory.records('users').get(owner.id)!.status = AccountStatus.DISABLED }
    expect((await failure(auth, 'saveProfile', personalInput)).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(owner.id)?.personalProfile).toMatchObject({ nickname: '测试消费者', gender: 'female' })
    memory.records('users').get(owner.id)!.status = AccountStatus.ACTIVE
    memory.faults.beforeTransaction = () => { delete memory.records('users').get(owner.id)!.phoneBoundAt }
    expect((await failure(auth, 'saveProfile', personalInput)).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('users').get(owner.id)?.personalProfile).toMatchObject({ nickname: '测试消费者', gender: 'female' })
  })
})

describe('persistent Cloud AI daily quotas', () => {
  const day = new Date('2026-10-08T01:00:00.000Z')
  const assistantConfig = { areas: [{ id: 'sysu-zhuhai', name: '广州中大珠海', shortName: '中大珠海', enabled: true }], styleTags: ['写真妆'], sceneTags: ['写真拍摄'] }

  it('does not access quota records for status, local rules, missing provider or invalid requests', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'unit-test-placeholder')
    const transport = vi.fn()
    vi.stubGlobal('fetch', transport)
    memory.context.openid = ''
    expect(await call(assistant, 'status')).toMatchObject({ configured: true })
    expect(await call(assistant, 'parse', { text: '中大珠海写真', config: assistantConfig, useAi: false })).toMatchObject({ source: 'rules' })
    vi.stubEnv('DEEPSEEK_API_KEY', '')
    await consumerFixture()
    expect(await call(assistant, 'parse', { text: '中大珠海写真', config: assistantConfig, useAi: true })).toMatchObject({ source: 'rules' })
    vi.stubEnv('DEEPSEEK_API_KEY', 'unit-test-placeholder')
    expect((await failure(assistant, 'parse', { text: '中大珠海写真', config: {}, useAi: true })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect(memory.collections.has('assistantUsage')).toBe(false)
    expect(transport).not.toHaveBeenCalled()
  })

  it('enforces the default per-visitor limit with hash-only UTC-day records and resets on the next UTC day', async () => {
    vi.stubEnv('AI_DAILY_VISITOR_LIMIT', '')
    vi.stubEnv('AI_DAILY_GLOBAL_LIMIT', '')
    expect(assistantDailyLimits()).toEqual({ visitor: 20, global: 200 })
    for (let count = 0; count < 20; count++) await reserveAssistantUsage(day)
    await expect(reserveAssistantUsage(day)).rejects.toMatchObject({ code: ErrorCode.PERMISSION_DENIED, details: { reason: 'AI_VISITOR_DAILY_LIMIT', limit: 20, day: '2026-10-08' } })
    const records = memory.records('assistantUsage')
    expect(records.get('global-2026-10-08')?.count).toBe(20)
    expect(records.size).toBe(2)
    const visitorIds = [...records.keys()].filter((id) => id.startsWith('visitor-'))
    expect(visitorIds[0]).toMatch(/^visitor-2026-10-08-[a-f0-9]{64}$/)
    expect(JSON.stringify([...records.values()])).not.toContain('new-publisher')
    for (const value of records.values()) expect(Object.keys(value).sort()).toEqual(['_id', 'count', 'day'])
    await reserveAssistantUsage(new Date('2026-10-09T00:00:00.000Z'))
    expect(records.get('global-2026-10-09')?.count).toBe(1)
    expect(records.size).toBe(4)
  })

  it('shares the global limit across visitors and rejects concurrent excess attempts atomically', async () => {
    vi.stubEnv('AI_DAILY_GLOBAL_LIMIT', '3')
    vi.stubEnv('AI_DAILY_VISITOR_LIMIT', '20')
    for (const openid of ['visitor-a', 'visitor-b', 'visitor-c']) { memory.context.openid = openid; await reserveAssistantUsage(day) }
    memory.context.openid = 'visitor-d'
    await expect(reserveAssistantUsage(day)).rejects.toMatchObject({ details: { reason: 'AI_GLOBAL_DAILY_LIMIT', limit: 3 } })
    expect(memory.records('assistantUsage').size).toBe(4)
    memory.records('assistantUsage').clear()
    vi.stubEnv('AI_DAILY_GLOBAL_LIMIT', '5')
    vi.stubEnv('AI_DAILY_VISITOR_LIMIT', '3')
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => reserveAssistantUsage(day)))
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(9)
    expect(memory.records('assistantUsage').get('global-2026-10-08')?.count).toBe(3)
    expect([...memory.records('assistantUsage').values()].map((value) => value.count)).toEqual([3, 3])
  })

  it('reserves before the provider call, blocks excess provider calls and counts failed attempts', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'unit-test-placeholder')
    vi.stubEnv('AI_DAILY_VISITOR_LIMIT', '1')
    vi.stubEnv('AI_DAILY_GLOBAL_LIMIT', '200')
    await consumerFixture()
    const transport = vi.fn().mockRejectedValue(new Error('provider unavailable'))
    vi.stubGlobal('fetch', transport)
    expect(await call(assistant, 'parse', { text: '中大珠海写真', config: assistantConfig, useAi: true })).toMatchObject({ source: 'rules' })
    expect((await failure(assistant, 'parse', { text: '再试一次', config: assistantConfig, useAi: true })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(transport).toHaveBeenCalledTimes(1)
    expect([...memory.records('assistantUsage').values()].map((value) => value.count)).toEqual([1, 1])
  })

  it('rolls back both counters on a write failure and never bypasses a missing collection', async () => {
    memory.faults.visitorWrite = true
    await expect(reserveAssistantUsage(day)).rejects.toThrow('quota write failed')
    expect(memory.records('assistantUsage').size).toBe(0)
    memory.faults.visitorWrite = false
    memory.faults.usageUnavailable = true
    await expect(reserveAssistantUsage(day)).rejects.toThrow('collection is unavailable')
    expect(memory.records('assistantUsage').size).toBe(0)
    expect(assistantDailyLimits({ AI_DAILY_VISITOR_LIMIT: '0', AI_DAILY_GLOBAL_LIMIT: 'Infinity' })).toEqual({ visitor: 20, global: 200 })
    expect(assistantDailyLimits({ AI_DAILY_VISITOR_LIMIT: '201', AI_DAILY_GLOBAL_LIMIT: '5001' })).toEqual({ visitor: 20, global: 200 })
  })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('CloudBase MVP contract', () => {
  it('handles a first publisher, rejects ownership overrides and completes moderation/public contact flow', async () => {
    const session = await loginPublisher()
    expect(await call<ArtistProfile | null>(publisher, 'getProfile')).toBeNull()
    expect(await call<Work[]>(publisher, 'listWorks')).toEqual([])
    const draft = await call<ArtistProfile>(publisher, 'saveProfile', { ...profileForm(), id: 'foreign-id', userId: 'foreign-user', status: 'APPROVED', disabled: true })
    expect(draft.id).not.toBe('foreign-id'); expect(draft.userId).toBe(session.user.id); expect(draft.status).toBe(ReviewStatus.DRAFT)
    expect(draft.services[0]).toMatchObject({ durationMinutes: 60, maxPeople: 3 })
    expect(draft.avatar).toBe(profileForm().avatar)
    await call(publisher, 'submitProfile')
    const work = await call<Work>(publisher, 'saveWork', { ...workForm(), artistId: 'foreign-artist', favoriteCount: 999 })
    expect(work.artistId).toBe(draft.id); expect(work.favoriteCount).toBe(0)
    await call(publisher, 'submitWork', { id: work.id })
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).artists).toEqual([])
    memory.context.openid = 'test-admin'
    const reviewed = await call<ArtistProfile>(admin, 'moderate', { target: 'profiles', id: draft.id, status: 'APPROVED', reason: '资料完整' })
    expect(reviewed.id).toBe(draft.id); expect(reviewed.status).toBe(ReviewStatus.APPROVED)
    await call(admin, 'moderate', { target: 'works', id: work.id, status: 'APPROVED', reason: '作品完整' })
    const catalog = await call<PublicCatalog>(publicCatalog, 'getCatalog')
    expect(catalog.artists[0]?.publicContact).toEqual({ wechatId: 'consented_wechat' })
    expect(catalog.artists[0]?.contacts).toEqual({ wechatId: '', phone: '', showWechat: false, showPhone: false })
    expect(catalog.works.map((item) => item.id)).toEqual([work.id])
    await call(admin, 'moderate', { target: 'publishers', id: draft.id, reason: '停用测试' })
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).works).toEqual([])
    memory.context.openid = 'new-publisher'
    expect((await failure(auth, 'loginPublisher')).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await failure(publisher, 'saveProfile', profileForm())).code).toBe(ErrorCode.PERMISSION_DENIED)
  })

  it('saves partial drafts but requires complete content and explicit rights for submission', async () => {
    await loginPublisher()
    const partial = { ...profileForm(), displayName: '', avatar: '', bio: '', areaIds: [], styles: [], services: [] }
    const draft = await call<ArtistProfile>(publisher, 'saveProfile', partial)
    expect(draft.status).toBe(ReviewStatus.DRAFT)
    expect((await failure(publisher, 'submitProfile')).code).toBe(ErrorCode.VALIDATION_ERROR)
    await call(publisher, 'saveProfile', profileForm())
    const work = await call<Work>(publisher, 'saveWork', { ...workForm(), title: '', image: '', rightsConfirmed: false })
    expect(work.rightsConfirmed).toBe(false)
    expect((await failure(publisher, 'submitWork', { id: work.id })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(publisher, 'saveWork', { ...workForm(), image: 'wxfile://tmp.png' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(publisher, 'saveProfile', {})).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(publisher, 'saveWork', { ...workForm(), description: '长'.repeat(301) })).code).toBe(ErrorCode.VALIDATION_ERROR)
  })

  it('walks over 100 catalog records and suppresses an account disabled independently of its profile', async () => {
    const session = await loginPublisher()
    const draft = await call<ArtistProfile>(publisher, 'saveProfile', profileForm())
    memory.records('artistProfiles').get(draft.id)!.status = ReviewStatus.APPROVED
    for (let index = 0; index < 205; index++) memory.records('works').set(`work-${index}`, { _id: `work-${index}`, id: `work-${index}`, ...workForm(), artistId: draft.id, status: ReviewStatus.APPROVED, createdAt: `2026-10-${String(index % 28 + 1).padStart(2, '0')}T00:00:00.000Z`, updatedAt: '2026-10-08T00:00:00.000Z' })
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).works).toHaveLength(205)
    expect(await call<Work[]>(publisher, 'listWorks')).toHaveLength(205)
    memory.records('users').get(session.user.id)!.status = AccountStatus.DISABLED
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).artists).toEqual([])
  })

  it('rejects legacy disabled states and stale review/feedback operations with domain errors', async () => {
    for (const status of ['FROZEN', 'DEACTIVATED', 'DISABLED']) {
      memory.records('users').set('existing', { id: 'existing', _id: 'existing', openid: 'new-publisher', role: UserRole.PUBLISHER, status, createdAt: '2026-10-08T00:00:00.000Z' })
      expect((await failure(auth, 'loginPublisher')).code).toBe(ErrorCode.PERMISSION_DENIED)
    }
    memory.records('users').delete('existing')
    await loginPublisher()
    const draft = await call<ArtistProfile>(publisher, 'saveProfile', profileForm())
    memory.context.openid = 'test-admin'
    expect((await failure(admin, 'moderate', { target: 'profiles', id: draft.id, status: 'APPROVED', reason: '状态测试' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(feedback, 'create', { targetType: 'WORK', reason: 'OTHER', description: '缺少举报对象' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(feedback, 'create', { targetType: 'APP', reason: 'OTHER', description: '短' })).code).toBe(ErrorCode.VALIDATION_ERROR)
  })
})

async function artistFixture() {
  memory.context.openid = 'new-publisher'
  const session = await loginPublisher()
  const profile = await call<ArtistProfile>(publisher, 'saveProfile', profileForm())
  memory.records('artistProfiles').get(profile.id)!.status = ReviewStatus.APPROVED
  return { user: session.user, profile }
}
async function consumerFixture(openid = 'consumer-a') {
  memory.context.openid = openid
  const session = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
  await call<SessionUser>(auth, 'bindPhone', { code: 'test-phone' })
  const user = await call<SessionUser>(auth, 'saveProfile', { gender: 'female', nickname: '测试消费者', avatar: '', bio: '' })
  return { ...session, user }
}
function bookingForm(artistId: string, hours = 10) {
  const day = bookingCalendarDate(new Date(Date.now() + 2 * 86400_000).toISOString())
  return { artistId, serviceId: 'service', consumerName: '预约测试用户', startAt: toBookingInstant(day, `${String(hours).padStart(2, '0')}:00`), endAt: toBookingInstant(day, `${String(hours + 1).padStart(2, '0')}:00`), people: 1, location: '广州中大珠海图书馆', notes: '请提前准备自然妆', contactConfirmed: true, archiveConsent: true }
}

describe('CloudBase verified-phone administrator policy', () => {
  const phone = '13800000009', otherPhone = '13800000008'
  beforeEach(() => { process.env.ADMIN_PHONES = phone })
  function authorizePhone(number = phone) {
    memory.phoneApi.mockResolvedValueOnce({ phoneInfo: { purePhoneNumber: number, countryCode: '86', watermark: { appid: 'test-app' } } })
  }
  it.each([UserRole.CONSUMER, UserRole.PUBLISHER])('recognizes the same verified owner from either %s client and keeps existing identity', async (role) => {
    const { user } = await call<AuthSession>(auth, 'login', { role, phone, phoneBound: true })
    expect(user.role).toBe(role); expect(user.phoneBound).toBe(false)
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await failure(auth, 'switchRole', { role: UserRole.CONSUMER })).code).toBe(ErrorCode.PERMISSION_DENIED)
    authorizePhone()
    const bound = await call<SessionUser>(auth, 'bindPhone', { code: 'verified-code', expectedPhone: phone })
    expect(bound).toMatchObject({ id: user.id, role: UserRole.ADMIN, phoneMasked: '138****0009' })
    expect(bound).not.toHaveProperty('phone'); expect(bound).not.toHaveProperty('openid')
    await call(auth, 'saveProfile', { gender: 'female', nickname: '原有用户', avatar: '', bio: '保留身份资料' })
    expect((await call<SessionUser>(auth, 'switchRole', { role: role === UserRole.CONSUMER ? UserRole.PUBLISHER : UserRole.CONSUMER })).role).toBe(UserRole.ADMIN)
    const again = await call<AuthSession>(auth, 'login', { role })
    expect(again.user).toMatchObject({ id: user.id, role: UserRole.ADMIN, personalProfile: { bio: '保留身份资料' } })
    expect((await call<ManagedAccount[]>(operations, 'accounts')).some((account) => account.id === user.id)).toBe(true)
  })
  it('requires server phone proof and compares expected phone before any binding mutation', async () => {
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
    expect((await failure(auth, 'bindPhone', { code: 'invalid', phone, role: UserRole.ADMIN })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(auth, 'bindPhone', { code: 'test-phone', expectedPhone: '123' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    authorizePhone()
    expect((await failure(auth, 'bindPhone', { code: 'test-phone', expectedPhone: otherPhone })).message).toContain('不一致')
    expect(memory.records('users').get(user.id)).not.toHaveProperty('phone')
    expect(memory.records('phoneBindings').size).toBe(0)
    authorizePhone(otherPhone)
    const bound = await call<SessionUser>(auth, 'bindPhone', { code: 'test-phone', phone, phoneBound: true, role: UserRole.ADMIN })
    expect(bound.role).toBe(UserRole.CONSUMER); expect(bound.phoneMasked).toBe('138****0008')
  })
  it('rechecks the current phone allowlist for every private request and revokes ADMIN when rebinding', async () => {
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.PUBLISHER })
    authorizePhone(); await call(auth, 'bindPhone', { code: 'test-phone' })
    await call(operations, 'accounts')
    process.env.ADMIN_PHONES = otherPhone
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.CONSUMER)
    process.env.ADMIN_PHONES = phone
    authorizePhone(otherPhone)
    expect((await call<SessionUser>(auth, 'bindPhone', { code: 'test-phone' })).role).toBe(UserRole.CONSUMER)
    expect(memory.records('users').get(user.id)!.role).toBe(UserRole.CONSUMER)
    expect(memory.records('phoneBindings').size).toBe(1)
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
  })
  it('ignores stored ADMIN, old openid grants and mocked identities under the configured phone policy', async () => {
    memory.context.openid = 'test-admin'
    expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect((await call<SessionUser>(auth, 'me')).role).toBe(UserRole.CONSUMER)
    for (const openid of ['mock_fake', 'demo_fake']) {
      memory.context.openid = openid
      const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
      Object.assign(memory.records('users').get(user.id)!, { phone, phoneBoundAt: new Date().toISOString(), role: UserRole.ADMIN })
      expect((await failure(operations, 'accounts')).code).toBe(ErrorCode.PERMISSION_DENIED)
    }
  })
  it('rejects a missing or foreign app watermark before issuing a phone-based administrator grant', async () => {
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
    memory.phoneApi.mockResolvedValueOnce({ phoneInfo: { purePhoneNumber: phone, countryCode: '86', watermark: { appid: '' } } })
    expect((await failure(auth, 'bindPhone', { code: 'test-phone' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect(memory.records('users').get(user.id)).not.toHaveProperty('phone')
  })
  it('preserves a legacy verified owner when the phoneBindings migration record is missing', async () => {
    const previous = memory.records('users').get('admin-user')!
    previous.phone = phone
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
    authorizePhone()
    expect((await failure(auth, 'bindPhone', { code: 'test-phone' })).message).toContain('已绑定其他微信账号')
    expect(memory.records('users').get(user.id)).not.toHaveProperty('phone')
    expect(memory.records('phoneBindings').size).toBe(0)
    expect(previous.openid).toBe('test-admin')
  })
  it('never deletes a foreign phone ownership record while replacing inconsistent legacy binding data', async () => {
    const { user } = await call<AuthSession>(auth, 'login', { role: UserRole.CONSUMER })
    Object.assign(memory.records('users').get(user.id)!, { phone: otherPhone, phoneBoundAt: '2026-10-08T00:00:00.000Z' })
    const legacyBindingId = createHash('sha256').update(otherPhone).digest('hex')
    const oldBinding = { _id: legacyBindingId, userId: 'foreign-verified-owner' }
    memory.records('phoneBindings').set(legacyBindingId, oldBinding)
    authorizePhone()
    expect((await call<SessionUser>(auth, 'bindPhone', { code: 'test-phone' })).role).toBe(UserRole.ADMIN)
    expect(memory.records('phoneBindings').get(legacyBindingId)).toEqual(oldBinding)
    expect(memory.records('phoneBindings').size).toBe(2)
  })
})

describe('CloudBase three portals', () => {
  it('accepts anonymous text reports including new illegal-content categories without reading private accounts', async () => {
    memory.context.openid = ''
    const before = structuredClone(memory.records('users'))
    for (const reason of [FeedbackReason.GAMBLING, FeedbackReason.DRUGS, FeedbackReason.ILLEGAL_REDIRECT]) {
      const report = await call<FeedbackReport>(feedback, 'create', { targetType: 'WORK', targetId: 'public-work', reason, description: '发现疑似违规内容，请管理团队核查', userId: 'forged-private-user', status: 'RESOLVED' })
      expect(report.reason).toBe(reason); expect(report.status).toBe('PENDING')
      expect(JSON.stringify(report)).not.toContain('forged-private-user')
    }
    expect(memory.records('users')).toEqual(before)
    expect(memory.records('feedbackReports').size).toBe(3)
    expect((await failure(feedback, 'create', { targetType: 'WORK', reason: FeedbackReason.OTHER, description: '缺少目标应被拒绝' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(feedback, 'create', { targetType: 'APP', reason: FeedbackReason.OTHER, description: '长'.repeat(501) })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(feedback, 'list')).code).toBe(ErrorCode.VALIDATION_ERROR)
  })
  it('requires server-verified phone authorization, masks accounts and denies forged admin roles and cross-account binding', async () => {
    const session = await call<AuthSession>(auth, 'loginPublisher', { phone: '13800000000', phoneBound: true })
    expect(session.user.phoneBound).toBe(false)
    expect((await failure(publisher, 'saveProfile', profileForm())).message).toContain('绑定')
    expect((await failure(auth, 'bindPhone', { code: 'invalid', phone: '13800000000' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    const bound = await call<SessionUser>(auth, 'bindPhone', { code: 'test-phone' })
    expect(bound.phoneBound).toBe(true); expect(bound.phoneMasked).toMatch(/^138\*{4}\d{4}$/)
    expect(JSON.stringify(bound)).not.toContain('openid')
    expect((await call<SessionUser>(auth, 'switchRole', { role: UserRole.CONSUMER })).role).toBe(UserRole.CONSUMER)
    expect((await call<SessionUser>(auth, 'switchRole', { role: UserRole.PUBLISHER })).role).toBe(UserRole.PUBLISHER)
    memory.context.openid = 'consumer-a'
    expect((await failure(auth, 'login', { role: UserRole.ADMIN })).code).toBe(ErrorCode.PERMISSION_DENIED)
    await call(auth, 'login', { role: UserRole.CONSUMER })
    const previous = [...memory.records('users').values()].find((user) => user.id === session.user.id)!
    memory.phoneApi.mockResolvedValueOnce({ phoneInfo: { purePhoneNumber: previous.phone as string, countryCode: '86', watermark: { appid: 'test-app' } } })
    expect((await failure(auth, 'bindPhone', { code: 'test-phone' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.phoneApi.mockResolvedValueOnce({ phoneInfo: { purePhoneNumber: '13800000002', countryCode: '86', watermark: { appid: 'foreign-app' } } })
    expect((await failure(auth, 'bindPhone', { code: 'test-phone' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(publisher, 'saveProfile', profileForm())).code).toBe(ErrorCode.PERMISSION_DENIED)
  })

  it('reserves a slot atomically against overlapping requests, releases cancellation and scopes private booking and calendar data', async () => {
    const { user: artistUser, profile } = await artistFixture()
    const consumer = await consumerFixture()
    const input = { ...bookingForm(profile.id), consentReceiptId: consentFixture() }
    const attempts = await Promise.all(Array.from({ length: 8 }, () => bookingMain({ action: 'create', payload: { ...input, demandSnapshot: { areaId: 'sysu-zhuhai', scene: '写真拍摄', style: '', people: 1, date: bookingCalendarDate(input.startAt), notes: '核对过的需求', identity: 'forged' }, consumerId: 'forged', contactPhone: '13800000000', status: BookingStatus.CONFIRMED, feeRule: { consumerRateBps: 0 }, feeEstimate: { baseAmountCents: 1 }, paymentStatus: 'PAID' } }, { requestId: 'race' })))
    expect(attempts.filter((result) => result.ok)).toHaveLength(1)
    const success = attempts.find((result) => result.ok)!
    if (!success.ok) throw new Error('no booking')
    const booking = success.data as Booking
    expect(booking.status).toBe(BookingStatus.REQUESTED); expect(booking.consumerId).toBe(consumer.user.id)
    expect(booking.contactPhone).not.toBe('13800000000'); expect(booking.publisherUserId).toBe(artistUser.id)
    expect(booking.demandSnapshot).toEqual({ areaId: 'sysu-zhuhai', scene: '写真拍摄', style: '', people: 1, date: bookingCalendarDate(input.startAt), notes: '核对过的需求' })
    expect(booking).toMatchObject({ feeRule: { consumerRateBps: 500, artistRateBps: 500 }, feeEstimate: { basis: 'REFERENCE_ONLY', breakdown: { baseAmountCents: 30000, consumerPayableCents: 31500, artistReceivableCents: 28500, platformFeeCents: 3000 } }, paymentStatus: 'NOT_ENABLED' })
    expect(memory.records('bookings').get(booking.id)?.feeEstimate).toEqual(booking.feeEstimate)
    expect(await call<Booking[]>(bookingMain, 'list', { scope: 'consumer' })).toHaveLength(1)
    memory.context.openid = 'unknown-guest'
    const slots = await call<AvailabilityBlock[]>(calendar, 'list', { artistId: profile.id })
    expect(slots).toHaveLength(1); expect(slots[0]?.note).toBe('已预约')
    expect(JSON.stringify(slots)).not.toContain(booking.consumerName); expect(JSON.stringify(slots)).not.toContain(booking.contactPhone)
    await consumerFixture('consumer-b')
    expect(await call(bookingMain, 'list', { scope: 'consumer' })).toEqual([])
    expect((await failure(bookingMain, 'update', { id: booking.id, status: BookingStatus.CANCELLED, reason: '越权操作测试' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.openid = 'consumer-a'
    await call(bookingMain, 'update', { id: booking.id, status: BookingStatus.CANCELLED, reason: '时间调整' })
    await call(bookingMain, 'create', { ...input, consentReceiptId: consentFixture() })
    memory.context.openid = 'new-publisher'
    expect(await call<Booking[]>(bookingMain, 'list', { scope: 'artist' })).toHaveLength(2)
    expect((await failure(calendar, 'create', { startAt: input.startAt, endAt: input.endAt, note: '私人事项' })).code).toBe(ErrorCode.VALIDATION_ERROR)
  })

  it('enforces unavailable blocks, booking service duration/capacity, state transitions and owner-only customer consent', async () => {
    const { profile } = await artistFixture()
    const blocked = bookingForm(profile.id, 12)
    const block = await call<AvailabilityBlock>(calendar, 'create', { startAt: blocked.startAt, endAt: blocked.endAt, note: '私人工作安排' })
    expect((await call<AvailabilityBlock[]>(calendar, 'list'))[0]?.note).toBe('私人工作安排')
    const publicBlocks = await call<AvailabilityBlock[]>(calendar, 'list', { artistId: profile.id })
    expect(publicBlocks[0]?.note).toBe('暂不接约'); expect(publicBlocks[0]?.publisherUserId).toBe('')
    const input = bookingForm(profile.id)
    await consumerFixture()
    expect((await failure(bookingMain, 'create', blocked)).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(bookingMain, 'create', { ...input, people: 4 })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(bookingMain, 'create', { ...input, endAt: new Date(Date.parse(input.startAt) + 15 * 60_000).toISOString() })).code).toBe(ErrorCode.VALIDATION_ERROR)
    const booking = await call<Booking>(bookingMain, 'create', { ...input, archiveConsent: false })
    expect((await failure(bookingMain, 'update', { id: booking.id, status: BookingStatus.CONFIRMED })).code).toBe(ErrorCode.VALIDATION_ERROR)
    memory.context.openid = 'new-publisher'
    const confirmed = await call<Booking>(bookingMain, 'update', { id: booking.id, status: BookingStatus.CONFIRMED })
    expect(confirmed.status).toBe(BookingStatus.CONFIRMED)
    expect((await failure(bookingMain, 'update', { id: booking.id, status: BookingStatus.COMPLETED })).code).toBe(ErrorCode.VALIDATION_ERROR)
    const form = { sourceBookingId: booking.id, name: booking.consumerName, phone: booking.contactPhone, wechatId: '', preferences: '自然妆', preparationNotes: '提前备齐工具', consentConfirmed: true }
    expect((await failure(customer, 'save', form)).code).toBe(ErrorCode.PERMISSION_DENIED)
    const record = await call<ClientRecord>(customer, 'save', { ...form, sourceBookingId: undefined })
    expect(await call<ClientRecord[]>(customer, 'list')).toHaveLength(1)
    await call(calendar, 'delete', { id: block.id })
    await consumerFixture('consumer-b')
    expect((await failure(customer, 'list')).code).toBe(ErrorCode.PERMISSION_DENIED)
    await call(auth, 'loginPublisher'); await call(publisher, 'saveProfile', profileForm())
    expect((await failure(customer, 'save', { ...form, sourceBookingId: undefined, id: record.id })).code).toBe(ErrorCode.PERMISSION_DENIED)
  })

  it('expires unconfirmed requests at their deadline, frees the lock and notifies both participants once', async () => {
    const { profile } = await artistFixture()
    await consumerFixture()
    const input = bookingForm(profile.id)
    const item = await call<Booking>(bookingMain, 'create', input)
    expect(Date.parse(item.expiresAt!) - Date.parse(item.createdAt)).toBe(24 * 3600_000)
    memory.records('bookings').get(item.id)!.expiresAt = new Date(Date.now() - 1000).toISOString()
    const next = await call<Booking>(bookingMain, 'create', input)
    expect(next.id).not.toBe(item.id)
    expect(memory.records('bookings').get(item.id)).toMatchObject({ status: BookingStatus.DECLINED, statusReason: '超时未确认，预约申请已自动关闭' })
    const firstNotices = [...memory.records('notifications').values()].filter((value) => value.bookingId === item.id)
    expect(firstNotices).toHaveLength(4)
    await call(calendar, 'list', { artistId: profile.id })
    expect([...memory.records('notifications').values()].filter((value) => value.bookingId === item.id)).toHaveLength(4)
    memory.context.openid = 'new-publisher'
    expect((await failure(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })).code).toBe(ErrorCode.VALIDATION_ERROR)
  })

  it('records fulfillment only after successful booking transitions and excludes automatic expiry', async () =>
  {
    vi.useFakeTimers()
    try
    {
      const { profile } = await artistFixture()
      await consumerFixture()
      process.env.ANALYTICS_HASH_SECRET = 'test-private-analytics-secret-at-least-32-chars'
      const completed = await call<Booking>(bookingMain, 'create', bookingForm(profile.id, 10))
      const cancelled = await call<Booking>(bookingMain, 'create', bookingForm(profile.id, 12))
      const declined = await call<Booking>(bookingMain, 'create', bookingForm(profile.id, 14))
      const expired = await call<Booking>(bookingMain, 'create', bookingForm(profile.id, 16))
      await call(bookingMain, 'update', { id: cancelled.id, status: BookingStatus.CANCELLED, reason: '时间调整' })
      expect((await failure(bookingMain, 'update', { id: completed.id, status: BookingStatus.COMPLETED })).code).toBe(ErrorCode.VALIDATION_ERROR)
      memory.context.openid = 'new-publisher'
      await call(bookingMain, 'update', { id: declined.id, status: BookingStatus.DECLINED, reason: '无法接约' })
      await call(bookingMain, 'update', { id: completed.id, status: BookingStatus.CONFIRMED })
      memory.records('bookings').get(expired.id)!.expiresAt = new Date(Date.now() - 1000).toISOString()
      await call(calendar, 'list', { artistId: profile.id })
      expect(memory.records('bookings').get(expired.id)?.status).toBe(BookingStatus.DECLINED)
      expect([...memory.records('analyticsDaily').values()].reduce((sum, day) => sum + Number(day.bookingCompleted), 0)).toBe(0)
      vi.setSystemTime(new Date(Date.parse(completed.endAt) + 1000))
      await call(bookingMain, 'update', { id: completed.id, status: BookingStatus.COMPLETED })
      expect((await failure(bookingMain, 'update', { id: completed.id, status: BookingStatus.COMPLETED })).code).toBe(ErrorCode.VALIDATION_ERROR)
      const days = [...memory.records('analyticsDaily').values()]
      for (const field of ['bookingCompleted', 'bookingCancelled', 'bookingDeclined', 'bookingConfirmed', 'cohortConfirmed'])
      {
        expect(days.reduce((sum, day) => sum + Number(day[field]), 0)).toBe(1)
      }
      const metrics = JSON.stringify([...memory.collections].filter(([name]) => name.startsWith('analytics')).map(([name, values]) => [name, [...values]]))
      expect(metrics).not.toMatch(/预约测试用户|图书馆|请提前准备|contactPhone|feeEstimate|consumerPayable|artistReceivable/)
    }
    finally
    {
      vi.useRealTimers()
    }
  })

  it('rechecks identity inside mutations if an account is disabled after request authentication', async () => {
    const { user, profile } = await artistFixture()
    await consumerFixture()
    memory.faults.beforeTransaction = () => { memory.records('users').get(user.id)!.status = AccountStatus.DISABLED }
    expect((await failure(bookingMain, 'create', bookingForm(profile.id))).code).toBe(ErrorCode.CONTENT_NOT_PUBLIC)
    expect(memory.records('bookings').size).toBe(0); expect(memory.records('scheduleDays').size).toBe(0)
    memory.records('users').get(user.id)!.status = AccountStatus.ACTIVE
    memory.context.openid = 'new-publisher'
    const input = bookingForm(profile.id)
    memory.faults.beforeTransaction = () => { memory.records('users').get(user.id)!.status = AccountStatus.DISABLED }
    expect((await failure(calendar, 'create', { startAt: input.startAt, endAt: input.endAt, note: '工作安排' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('availabilityBlocks').size).toBe(0)
    memory.records('users').get(user.id)!.status = AccountStatus.ACTIVE
    memory.faults.beforeTransaction = () => { memory.records('users').get(user.id)!.status = AccountStatus.DISABLED }
    expect((await failure(publisher, 'saveProfile', profileForm())).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(memory.records('artistProfiles').get(profile.id)?.status).toBe(ReviewStatus.APPROVED)
  })

  it('persists notices for only the recipient and sends one configured consented reminder without accepting forged trigger fields', async () => {
    const { profile } = await artistFixture()
    await consumerFixture()
    const input = bookingForm(profile.id)
    const item = await call<Booking>(bookingMain, 'create', input)
    const consumerNotices = await call<PlatformNotification[]>(notification, 'list')
    expect(consumerNotices).toHaveLength(1)
    memory.context.openid = 'new-publisher'
    expect((await failure(notification, 'read', { id: consumerNotices[0]!.id })).code).toBe(ErrorCode.PERMISSION_DENIED)
    await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    expect(await call(notification, 'settings')).toEqual({ enabled: false, templateId: '' })
    vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_ID', 'template-test')
    vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_FIELDS', '{"thing1":"title","time2":"time","thing3":"location"}')
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    await call(notification, 'subscribe', { bookingId: item.id, accepted: false })
    expect(memory.records('reminderGrants').size).toBe(0)
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    const at = new Date(Date.parse(input.startAt) - 2 * 3600_000)
    expect(await runReminders(at)).toEqual({ reminders: 2, sent: 1, failed: 0 })
    expect(await runReminders(at)).toEqual({ reminders: 0, sent: 0, failed: 0 })
    expect(memory.messageApi).toHaveBeenCalledTimes(1)
    expect([...memory.records('reminderGrants').values()][0]?.remaining).toBe(0)
    await call(notification, 'subscribe', { bookingId: item.id, accepted: false })
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    expect(await runReminders(at)).toEqual({ reminders: 0, sent: 0, failed: 0 })
    expect(memory.messageApi).toHaveBeenCalledTimes(1)
    memory.context.openid = 'consumer-a'
    expect((await failure(reminder, 'run', { Source: 'wx_trigger', Type: 'Timer' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    expect(await call<PlatformNotification[]>(notification, 'list')).toHaveLength(3)
    memory.context.openid = ''; memory.context.source = 'wx_trigger'
    expect(await call(reminder, 'run')).toEqual({ reminders: 0, sent: 0, failed: 0 })
  })

  it('keeps failed push attempts observable without duplicate retries or consuming the grant', async () => {
    const { profile } = await artistFixture()
    await consumerFixture(); const item = await call<Booking>(bookingMain, 'create', bookingForm(profile.id))
    memory.context.openid = 'new-publisher'; await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_ID', 'template-test'); vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_FIELDS', '{"thing1":"title","time2":"time"}')
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    memory.messageApi.mockRejectedValueOnce(new Error('provider unsure'))
    const at = new Date(Date.parse(item.startAt) - 3600_000)
    expect((await runReminders(at)).failed).toBe(1)
    expect([...memory.records('reminderGrants').values()][0]?.remaining).toBe(1)
    expect([...memory.records('reminderDeliveries').values()][0]?.failureCode).toBe('DELIVERY_UNCONFIRMED')
    await call(notification, 'subscribe', { bookingId: item.id, accepted: false })
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    await runReminders(at); expect(memory.messageApi).toHaveBeenCalledTimes(1)
  })

  it('does not let expired or inactive reminder grants block an eligible future booking', async () => {
    const { profile } = await artistFixture()
    await consumerFixture(); const item = await call<Booking>(bookingMain, 'create', bookingForm(profile.id))
    memory.context.openid = 'new-publisher'; await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_ID', 'template-test'); vi.stubEnv('WECHAT_SUBSCRIBE_TEMPLATE_FIELDS', '{"thing1":"title","time2":"time"}')
    await call(notification, 'subscribe', { bookingId: item.id, accepted: true })
    const at = new Date(Date.parse(item.startAt) - 3600_000)
    for (let index = 0; index < 205; index++) {
      const id = `expired-booking-${index}`
      memory.records('bookings').set(id, { ...item, id, _id: id, status: BookingStatus.CONFIRMED, startAt: new Date(at.getTime() - 86400_000).toISOString(), endAt: new Date(at.getTime() - 23 * 3600_000).toISOString() })
      memory.records('reminderGrants').set(`expired-grant-${index}`, { id: `expired-grant-${index}`, bookingId: id, userId: item.publisherUserId, templateId: 'template-test', remaining: 1, acceptedAt: new Date(at.getTime() - 2 * 86400_000).toISOString() })
    }
    expect(await runReminders(at)).toEqual({ reminders: 2, sent: 1, failed: 0 })
    expect(memory.messageApi).toHaveBeenCalledTimes(1)
  })

  it('supports audited governance and clearly identified published campaigns while protecting administrator accounts', async () => {
    const { user, profile } = await artistFixture()
    memory.context.openid = 'test-admin'
    const accounts = await call<ManagedAccount[]>(operations, 'accounts')
    expect(accounts.some((account) => account.id === user.id)).toBe(true)
    expect(JSON.stringify(accounts)).not.toContain('new-publisher')
    const input = { title: '校园毕业妆造活动', areaId: 'sysu-zhuhai', scene: '写真拍摄', date: bookingCalendarDate(new Date(Date.now() + 2 * 86400_000).toISOString()), people: 20, budgetPerPerson: 300, description: '由管理团队协调毕业照妆造服务，具体时间由双方确认。', sponsorName: '校园工作室', isSponsored: true, status: CampaignStatus.DRAFT, assignedArtistIds: [profile.id] }
    const draft = await call<Campaign>(operations, 'saveCampaign', input)
    expect(await call(publicCatalog, 'getCampaigns')).toEqual([])
    const published = await call<Campaign>(operations, 'saveCampaign', { ...input, id: draft.id, status: CampaignStatus.PUBLISHED })
    expect((await call<Campaign[]>(publicCatalog, 'getCampaigns'))[0]?.isSponsored).toBe(true)
    expect((await call<Campaign[]>(publicCatalog, 'getCampaigns'))[0]?.createdBy).toBe('')
    expect(published.assignedArtistIds).toEqual([profile.id])
    expect((await failure(operations, 'saveCampaign', { ...input, status: CampaignStatus.PUBLISHED, description: '下载别的APP进行预约 https://example.com' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(operations, 'saveCampaign', { ...input, areaId: 'not-open' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(operations, 'saveCampaign', { ...input, scene: 'not-open' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect((await failure(operations, 'updateAccount', { id: 'admin-user', status: AccountStatus.DISABLED, reason: '锁号测试' })).code).toBe(ErrorCode.PERMISSION_DENIED)
    const disabled = await call<ManagedAccount>(operations, 'updateAccount', { id: user.id, status: AccountStatus.DISABLED, reason: '核查诈骗账号' })
    expect(disabled).toMatchObject({ id: user.id, status: AccountStatus.DISABLED, workCount: 0, wechatBound: true, phoneBound: true })
    expect(disabled.phoneMasked).toMatch(/^138\*{4}\d{4}$/); expect(Array.isArray(disabled.riskLabels)).toBe(true)
    expect((await call<Campaign[]>(publicCatalog, 'getCampaigns'))[0]?.assignedArtistIds).toEqual([])
    memory.context.openid = 'new-publisher'; expect((await failure(auth, 'loginPublisher')).code).toBe(ErrorCode.PERMISSION_DENIED)
    memory.context.openid = 'test-admin'; await call(operations, 'updateAccount', { id: user.id, status: AccountStatus.ACTIVE, reason: '核查后恢复' })
    expect(memory.records('artistProfiles').get(profile.id)?.status).toBe(ReviewStatus.DRAFT)
    expect(memory.records('moderationActions').size).toBeGreaterThan(0)
  })

  it('upserts a single consented customer record per confirmed booking and rejects premature archiving', async () => {
    const { profile } = await artistFixture()
    await consumerFixture()
    const item = await call<Booking>(bookingMain, 'create', bookingForm(profile.id))
    memory.context.openid = 'new-publisher'
    const input = { sourceBookingId: item.id, name: item.consumerName, phone: item.contactPhone, wechatId: '', preferences: '自然妆', preparationNotes: '提前备齐工具', consentConfirmed: true }
    expect((await failure(customer, 'save', input)).code).toBe(ErrorCode.PERMISSION_DENIED)
    await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    const records = await Promise.all(Array.from({ length: 6 }, () => call<ClientRecord>(customer, 'save', input)))
    expect(new Set(records.map((record) => record.id)).size).toBe(1)
    expect(memory.records('clientRecords').size).toBe(1)
    expect((await call<ClientRecord[]>(customer, 'list'))[0]?.sourceBookingId).toBe(item.id)
  })

  it('preserves existing confirmed appointments when accounts are disabled and allows the active consumer to cancel explicitly', async () => {
    const { user, profile } = await artistFixture()
    await consumerFixture(); const item = await call<Booking>(bookingMain, 'create', bookingForm(profile.id))
    memory.context.openid = 'new-publisher'; await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CONFIRMED })
    const notices = memory.records('notifications').size
    memory.context.openid = 'test-admin'
    await call<ManagedAccount>(operations, 'updateAccount', { id: user.id, status: AccountStatus.DISABLED, reason: '核查账号异常' })
    expect(memory.records('bookings').get(item.id)?.status).toBe(BookingStatus.CONFIRMED)
    expect([...memory.records('scheduleDays').values()][0]?.entries).toHaveLength(1)
    expect(memory.records('notifications').size).toBe(notices)
    memory.context.openid = 'consumer-a'
    await call(bookingMain, 'update', { id: item.id, status: BookingStatus.CANCELLED, reason: '与平台沟通后取消' })
    expect([...memory.records('scheduleDays').values()][0]?.entries).toHaveLength(0)
    memory.context.openid = 'test-admin'
    await call(operations, 'updateAccount', { id: user.id, status: AccountStatus.ACTIVE, reason: '核查后恢复' })
    memory.records('artistProfiles').get(profile.id)!.status = ReviewStatus.APPROVED
    memory.context.openid = 'consumer-a'
    const next = await call<Booking>(bookingMain, 'create', bookingForm(profile.id))
    memory.context.openid = 'new-publisher'; await call(bookingMain, 'update', { id: next.id, status: BookingStatus.CONFIRMED })
    memory.context.openid = 'test-admin'; await call(admin, 'moderate', { target: 'publishers', id: profile.id, reason: '旧入口账号停用' })
    expect(memory.records('bookings').get(next.id)?.status).toBe(BookingStatus.CONFIRMED)
    expect([...memory.records('scheduleDays').values()][0]?.entries).toHaveLength(1)
  })
})


describe('Cloud gender policy enforcement beyond the UI', () => {
  it.each([
    ['female', 'female', 'same_gender', true], ['male', 'male', 'same_gender', true],
    ['female', 'male', 'same_gender', false], ['male', 'female', 'same_gender', false],
    ['female', 'male', 'all', true], ['male', 'female', 'all', true],
    [undefined, 'female', 'all', false], ['female', undefined, 'all', false], ['female', 'female', undefined, false],
  ])('checks canonical self-reports %s/%s and policy %s before creating a request', async (consumerGender, artistGender, scope, allowed) => {
    const artist = await artistFixture()
    const consumer = await consumerFixture()
    const owner = memory.records('users').get(artist.user.id)!
    ;(owner.personalProfile as Record<string, unknown>).gender = artistGender
    ;(memory.records('users').get(consumer.user.id)!.personalProfile as Record<string, unknown>).gender = consumerGender
    memory.records('artistProfiles').get(artist.profile.id)!.serviceGenderScope = scope
    // A stale or forged public profile value never replaces the account self-report.
    memory.records('artistProfiles').get(artist.profile.id)!.gender = 'female'
    const result = await bookingMain({ action: 'create', payload: { ...bookingForm(artist.profile.id), consentReceiptId: consentFixture() } }, { requestId: 'gender-create' })
    expect(result.ok).toBe(allowed)
    expect(memory.records('bookings').size).toBe(allowed ? 1 : 0)
  })
  it.each(['consumer-missing', 'artist-missing', 'scope-missing', 'opposite-same-only', 'legacy-region'])('rechecks %s when accepting an already requested booking', async change => {
    const artist = await artistFixture()
    const consumer = await consumerFixture()
    const sent = await call<Booking>(bookingMain, 'create', bookingForm(artist.profile.id))
    if (change === 'consumer-missing') delete (memory.records('users').get(consumer.user.id)!.personalProfile as Record<string, unknown>).gender
    if (change === 'artist-missing') delete (memory.records('users').get(artist.user.id)!.personalProfile as Record<string, unknown>).gender
    if (change === 'scope-missing') delete memory.records('artistProfiles').get(artist.profile.id)!.serviceGenderScope
    if (change === 'opposite-same-only') { (memory.records('users').get(artist.user.id)!.personalProfile as Record<string, unknown>).gender = 'male'; memory.records('artistProfiles').get(artist.profile.id)!.serviceGenderScope = 'same_gender' }
    if (change === 'legacy-region') memory.records('artistProfiles').get(artist.profile.id)!.areaIds = ['gdu-town']
    memory.context.openid = 'new-publisher'
    expect((await failure(bookingMain, 'update', { id: sent.id, status: 'CONFIRMED' })).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect(memory.records('bookings').get(sent.id)!.status).toBe(BookingStatus.REQUESTED)
    memory.context.openid = 'consumer-a'
    expect((await call<Booking>(bookingMain, 'update', { id: sent.id, status: 'CANCELLED', reason: '计划调整' })).status).toBe(BookingStatus.CANCELLED)
  })
  it('publishes the latest account self-report and blocks former-region saves through a direct API call', async () => {
    const artist = await artistFixture()
    memory.records('users').get(artist.user.id)!.personalProfile = { nickname: '本人资料', gender: 'male', bio: '', avatar: '', updatedAt: new Date().toISOString() }
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).artists.find(profile => profile.id === artist.profile.id)?.gender).toBe('male')
    memory.context.openid = 'new-publisher'
    expect((await failure(publisher, 'saveProfile', { ...profileForm(), areaIds: ['gdu-town'] })).code).toBe(ErrorCode.VALIDATION_ERROR)
    delete (memory.records('users').get(artist.user.id)!.personalProfile as Record<string, unknown>).gender
    expect((await call<PublicCatalog>(publicCatalog, 'getCatalog')).artists.find(profile => profile.id === artist.profile.id)?.gender).toBeUndefined()
  })
})


describe('CloudBase approved campus boundaries', () => {
  it('accepts SCNU publishing, exposes its catalog and campaign, and allows a new booking and confirmation', async () => {
    await loginPublisher()
    const profile = await call<ArtistProfile>(publisher, 'saveProfile', { ...profileForm(), areaIds: ['scnu-gz-university-town'] })
    await call(publisher, 'submitProfile')
    memory.records('artistProfiles').get(profile.id)!.status = ReviewStatus.APPROVED
    const work = await call<Work>(publisher, 'saveWork', { ...workForm(), areaId: 'scnu-gz-university-town' })
    await call(publisher, 'submitWork', { id: work.id })
    memory.records('works').get(work.id)!.status = ReviewStatus.APPROVED
    const catalog = await call<PublicCatalog>(publicCatalog, 'getCatalog')
    expect(catalog.artists.map(item => item.id)).toEqual([profile.id])
    expect(catalog.works.map(item => item.id)).toEqual([work.id])
    expect(catalog.config.areas.filter(area => area.enabled).map(area => area.id)).toEqual(['sysu-zhuhai', 'scnu-gz-university-town'])
    await consumerFixture()
    const booking = await call<Booking>(bookingMain, 'create', { ...bookingForm(profile.id), location: '华师大学城图书馆' })
    expect(booking.status).toBe(BookingStatus.REQUESTED)
    memory.context.openid = 'new-publisher'
    expect((await call<Booking>(bookingMain, 'update', { id: booking.id, status: BookingStatus.CONFIRMED })).status).toBe(BookingStatus.CONFIRMED)
    memory.context.openid = 'test-admin'
    const campaign = await call<Campaign>(operations, 'saveCampaign', { title: '华师大学城写真活动', areaId: 'scnu-gz-university-town', scene: '写真拍摄', date: bookingCalendarDate(booking.startAt), people: 10, description: '活动安排由管理团队与参与者提前沟通确认。', sponsorName: '', isSponsored: false, status: CampaignStatus.PUBLISHED, assignedArtistIds: [profile.id] })
    expect((await call<Campaign[]>(publicCatalog, 'getCampaigns')).map(item => item.id)).toEqual([campaign.id])
  })
  it.each(['sysu-guangzhou-south', 'sysu-guangzhou-north', 'sysu-shenzhen', 'gdu-town', 'panyu', 'haizhu', 'tianhe'])('rejects %s even if stale storage marks it enabled', async areaId => {
    const config = memory.records('appConfig').get('main')!
    config.areas = [...config.areas as object[], { id: areaId, name: '旧地区', shortName: '旧区', city: '广州', enabled: true }]
    const { profile } = await artistFixture()
    expect((await failure(publisher, 'saveProfile', { ...profileForm(), areaIds: [areaId] })).code).toBe(ErrorCode.VALIDATION_ERROR)
    memory.records('artistProfiles').get(profile.id)!.areaIds = [areaId]
    memory.records('works').set('closed-work', { ...workForm(), id: 'closed-work', _id: 'closed-work', artistId: profile.id, areaId, status: ReviewStatus.APPROVED, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
    const catalog = await call<PublicCatalog>(publicCatalog, 'getCatalog')
    expect(catalog.artists).toEqual([]); expect(catalog.works).toEqual([])
    await consumerFixture()
    expect((await failure(bookingMain, 'create', bookingForm(profile.id))).code).toBe(ErrorCode.VALIDATION_ERROR)
    expect(memory.records('bookings').size).toBe(0)
    memory.context.openid = 'test-admin'
    const campaign = { id: 'closed-campaign', title: '待开放校区活动', areaId, scene: '写真拍摄', date: bookingCalendarDate(bookingForm(profile.id).startAt), people: 10, description: '测试待开放校区不得发布公开活动。', sponsorName: '', isSponsored: false, status: CampaignStatus.PUBLISHED, assignedArtistIds: [] }
    expect((await failure(operations, 'saveCampaign', campaign)).code).toBe(ErrorCode.VALIDATION_ERROR)
    memory.records('campaigns').set(campaign.id, campaign)
    expect(await call<Campaign[]>(publicCatalog, 'getCampaigns')).toEqual([])
  })
})


describe('CloudBase public availability snapshots', () =>
{
  it('returns merged busy intervals only, without private identities or writes', async () =>
  {
    const { profile } = await artistFixture()
    await consumerFixture()
    const input = bookingForm(profile.id)
    const booking = await call<Booking>(bookingMain, 'create', input)
    memory.records('availabilityBlocks').set('private-block-id', { id: 'private-block-id', artistId: profile.id, publisherUserId: 'private-owner', startAt: input.startAt, endAt: input.endAt, note: '私密工作安排', createdAt: 'private-createdAt' })
    const before = structuredClone(memory.collections)
    memory.context.openid = ''
    const snapshot = await call<import('@makeup-tool/contracts').PublicAvailabilitySnapshot>(calendar, 'publicList', { artistIds: [profile.id], date: bookingCalendarDate(input.startAt), consumerId: 'forged-reader' })
    expect(snapshot).toEqual({ date: bookingCalendarDate(input.startAt), checkedAt: expect.any(String), artists: [{ artistId: profile.id, checked: true, busy: [{ startAt: input.startAt, endAt: input.endAt }] }] })
    expect(JSON.stringify(snapshot)).not.toMatch(/私密|private-block-id|private-owner|private-createdAt|forged-reader/)
    expect(JSON.stringify(snapshot)).not.toContain(booking.consumerName)
    expect(JSON.stringify(snapshot)).not.toContain(booking.id)
    expect(memory.collections).toEqual(before)
  })
  it('never confirms hidden profiles, disabled owners, inactive campuses or missing artists', async () =>
  {
    const { profile, user } = await artistFixture()
    const date = bookingCalendarDate(bookingForm(profile.id).startAt)
    const hidden = async () => expect((await call<import('@makeup-tool/contracts').PublicAvailabilitySnapshot>(calendar, 'publicList', { artistIds: [profile.id, 'missing-artist'], date })).artists).toEqual([{ artistId: profile.id, checked: false, busy: [] }, { artistId: 'missing-artist', checked: false, busy: [] }])
    memory.records('users').get(user.id)!.status = AccountStatus.DISABLED
    await hidden()
    memory.records('users').get(user.id)!.status = AccountStatus.ACTIVE
    memory.records('artistProfiles').get(profile.id)!.status = ReviewStatus.PENDING
    await hidden()
    memory.records('artistProfiles').get(profile.id)!.status = ReviewStatus.APPROVED
    memory.records('artistProfiles').get(profile.id)!.areaIds = ['sysu-shenzhen']
    await hidden()
  })
  it('rejects oversized or out-of-range public queries', async () =>
  {
    const { profile } = await artistFixture()
    const date = bookingCalendarDate(bookingForm(profile.id).startAt)
    for (const payload of [{ artistIds: Array(13).fill(profile.id), date }, { artistIds: [profile.id], date: '2026-02-31' }, { artistIds: [profile.id], date: '2020-01-01' }, { artistIds: [profile.id], date: '2030-01-01' }]) expect((await failure(calendar, 'publicList', payload)).code).toBe(ErrorCode.VALIDATION_ERROR)
  })
})


describe('CloudBase public availability resource bounds', () =>
{
  it.each(['availabilityBlocks', 'bookings'])('fails closed when %s exceeds 200 rows and stops after the overflow probe', async collection =>
  {
    const { profile } = await artistFixture()
    const input = bookingForm(profile.id)
    for (let index = 0; index < 201; index++) memory.records(collection).set(`history-${index}`, { _id: `history-${index}`, id: `history-${index}`, artistId: profile.id, startAt: input.startAt, endAt: input.endAt, status: BookingStatus.REQUESTED })
    const reads = vi.spyOn(memory.database, 'collection')
    const snapshot = await call<import('@makeup-tool/contracts').PublicAvailabilitySnapshot>(calendar, 'publicList', { artistIds: [profile.id], date: bookingCalendarDate(input.startAt) })
    expect(snapshot.artists).toEqual([{ artistId: profile.id, checked: false, busy: [] }])
    expect(reads.mock.calls.filter(([name]) => name === collection)).toHaveLength(3)
    memory.records(collection).delete('history-200')
    const complete = await call<import('@makeup-tool/contracts').PublicAvailabilitySnapshot>(calendar, 'publicList', { artistIds: [profile.id], date: bookingCalendarDate(input.startAt) })
    expect(complete.artists).toEqual([{ artistId: profile.id, checked: true, busy: [{ startAt: input.startAt, endAt: input.endAt }] }])
  })
})


describe('CloudBase public availability deadline boundaries', () =>
{
  it('ignores requests exactly at expiry, uses legacy deadlines and never writes during the public read', async () =>
  {
    const { profile } = await artistFixture()
    const date = bookingCalendarDate(bookingForm(profile.id).startAt)
    const at = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(at)
    const row = (hour: number, expiry: number | undefined, created: number, status = BookingStatus.REQUESTED) => ({ id: `deadline-${hour}`, artistId: profile.id, status, startAt: toBookingInstant(date, `${hour}:00`), endAt: toBookingInstant(date, `${hour + 1}:00`), createdAt: new Date(created).toISOString(), ...(expiry === undefined ? {} : { expiresAt: new Date(expiry).toISOString() }) })
    for (const item of [row(10, at, at - 3600_000), row(11, at + 1, at - 3600_000), row(12, at - 1, at - 3600_000, BookingStatus.CONFIRMED), row(14, undefined, at - 86400_000), row(15, undefined, at - 86400_000 + 1)]) memory.records('bookings').set(item.id, item)
    memory.records('availabilityBlocks')
    const before = structuredClone(memory.collections)
    const snapshot = await call<import('@makeup-tool/contracts').PublicAvailabilitySnapshot>(calendar, 'publicList', { artistIds: [profile.id], date })
    expect(snapshot.artists).toEqual([{ artistId: profile.id, checked: true, busy: [{ startAt: toBookingInstant(date, '11:00'), endAt: toBookingInstant(date, '13:00') }, { startAt: toBookingInstant(date, '15:00'), endAt: toBookingInstant(date, '16:00') }] }])
    expect(memory.collections).toEqual(before)
    expect(memory.records('bookings').get('deadline-10')!.status).toBe(BookingStatus.REQUESTED)
  })
})

function legalInput(scene: 'FACE_LOCAL_ANALYSIS' | 'STYLE_AI_SUMMARY' | 'BOOKING_SERVICE' = 'BOOKING_SERVICE')
{
  const document = getLegalDocument(scene)
  return { scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: getLegalServiceStatus(process.env).serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat' }
}

describe('Cloud法律凭证不可绕过服务端校验', () =>
{
  it('主体空白关闭正式入口但保留撤回渠道，本机演示凭证不充当云凭证', async () =>
  {
    const { profile } = await artistFixture()
    await consumerFixture()
    process.env.LEGAL_OPERATOR_NAME = ''
    expect(await call(legalMain, 'status')).toMatchObject({ ready: false, aiReady: false, recordMode: 'server' })
    const created = await legalMain({ action: 'create', payload: legalInput() }, {})
    expect(created.ok).toBe(false)
    const booked = await bookingMain({ action: 'create', payload: bookingForm(profile.id) }, {})
    expect(booked.ok).toBe(false)
    const transport = vi.fn()
    vi.stubGlobal('fetch', transport)
    const ai = await assistant({ action: 'parse', payload: { text: '自然妆', config: { areas: [], styleTags: [], sceneTags: [] }, useAi: true, consentReceiptId: 'device-demo-only' } }, {})
    expect(ai.ok).toBe(false)
    expect(transport).not.toHaveBeenCalled()
    expect(memory.records('legalConsents').size).toBe(0)
    expect(memory.records('bookings').size).toBe(0)
  })

  it('成年、协议和数据处理必须分别为true，拒绝过期hash和客户端主体时间', async () =>
  {
    const { user } = await consumerFixture()
    for (const invalid of [{ adultConfirmed: false }, { accepted: false }, { dataProcessingConfirmed: false }, { adultConfirmed: undefined }, { version: 'old' }, { contentHash: 'forged' }, { subjectId: 'other-account' }, { acceptedAt: 'forged-time' }, { serviceContextHash: 'forged' }, { photo: 'data:image/png;base64,abc' }])
    {
      const result = await legalMain({ action: 'create', payload: { ...legalInput(), ...invalid } }, {})
      expect(result.ok).toBe(false)
    }
    expect(memory.records('legalConsents').size).toBe(0)
    const result = await legalMain({ action: 'create', payload: legalInput() }, {})
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const receipt = result.data as { id: string; acceptedAt: string }
    expect(Number.isFinite(Date.parse(receipt.acceptedAt))).toBe(true)
    expect(memory.records('legalConsents').get(receipt.id)).toMatchObject({ subjectId: user.id, adultConfirmed: true, operatorName: '测试运营主体', processingBasis: 'CONSENT', retentionBasis: 'CONSENT_PROOF_AND_DISPUTE_HANDLING' })
    expect(JSON.stringify(memory.records('legalConsents').get(receipt.id))).not.toMatch(/photo|landmarks|birth|identityCard|ipAddress/)
  })

  it('服务主体展示上下文变更后拒绝旧确认，不写入新凭证', async () =>
  {
    await consumerFixture()
    const input = legalInput()
    process.env.LEGAL_CONTACT = 'changed@example.test'
    expect((await legalMain({ action: 'create', payload: input }, {})).ok).toBe(false)
    expect(memory.records('legalConsents').size).toBe(0)
  })

  it('缺少、跨账号、不同场景、已撤回以及伪造的设备凭证均不能创建预约', async () =>
  {
    const { profile } = await artistFixture()
    const owner = await consumerFixture()
    const id = consentFixture()
    const faceId = consentFixture('FACE_LOCAL_ANALYSIS')
    const withdrawn = consentFixture()
    await call(legalMain, 'withdraw', { id: withdrawn })
    const demoId = consentFixture()
    memory.records('legalConsents').get(demoId)!.recordMode = 'device-demo'
    for (const consentReceiptId of [undefined, 'forged', faceId, withdrawn, demoId])
    {
      const result = await bookingMain({ action: 'create', payload: { ...bookingForm(profile.id), consentReceiptId } }, {})
      expect(result.ok).toBe(false)
    }
    await consumerFixture('consumer-b')
    const crossAccount = await bookingMain({ action: 'create', payload: { ...bookingForm(profile.id), consentReceiptId: id } }, {})
    expect(crossAccount.ok).toBe(false)
    const withdrawOther = await legalMain({ action: 'withdraw', payload: { id } }, {})
    expect(withdrawOther.ok).toBe(false)
    expect(memory.records('bookings').size).toBe(0)
    expect(memory.records('legalConsents').get(id)?.subjectId).toBe(owner.user.id)
    expect(memory.records('legalConsents').get(withdrawn)?.withdrawnAt).toEqual(expect.any(String))
  })

  it('双方接受凭证独立绑定，同一预约事务失败时撤销凭证绑定', async () =>
  {
    const { profile } = await artistFixture()
    await consumerFixture()
    const consumerReceipt = consentFixture()
    const first = await bookingMain({ action: 'create', payload: { ...bookingForm(profile.id), consentReceiptId: consumerReceipt } }, {})
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const booking = first.data as Booking
    expect(memory.records('legalConsents').get(consumerReceipt)?.bookingId).toBe(booking.id)
    const secondReceipt = consentFixture()
    const collision = await bookingMain({ action: 'create', payload: { ...bookingForm(profile.id), consentReceiptId: secondReceipt } }, {})
    expect(collision.ok).toBe(false)
    expect(memory.records('legalConsents').get(secondReceipt)).not.toHaveProperty('bookingId')
    expect(memory.records('bookings').size).toBe(1)
    memory.context.openid = 'new-publisher'
    expect((await bookingMain({ action: 'update', payload: { id: booking.id, status: BookingStatus.CONFIRMED } }, {})).ok).toBe(false)
    expect((await bookingMain({ action: 'update', payload: { id: booking.id, status: BookingStatus.CONFIRMED, consentReceiptId: consumerReceipt } }, {})).ok).toBe(false)
    const providerReceipt = consentFixture()
    const confirmed = await bookingMain({ action: 'update', payload: { id: booking.id, status: BookingStatus.CONFIRMED, consentReceiptId: providerReceipt } }, {})
    expect(confirmed.ok).toBe(true)
    expect(memory.records('bookings').get(booking.id)).toMatchObject({ consentReceiptId: consumerReceipt, providerConsentReceiptId: providerReceipt })
    expect(memory.records('legalConsents').get(providerReceipt)?.bookingId).toBe(booking.id)
    memory.context.openid = 'consumer-a'
    const reused = await bookingMain({ action: 'create', payload: { ...bookingForm(profile.id, 12), consentReceiptId: consumerReceipt } }, {})
    expect(reused.ok).toBe(false)
    const withdrawn = await call<{ withdrawnAt: string }>(legalMain, 'withdraw', { id: consumerReceipt })
    expect(withdrawn.withdrawnAt).toEqual(expect.any(String))
    expect(memory.records('legalConsents').get(consumerReceipt)?.bookingId).toBe(booking.id)
    expect(memory.records('bookings').has(booking.id)).toBe(true)
  })

  it('远程需求AI必须核对同账户有效凭证及接收方，失败前不调用模型', async () =>
  {
    await consumerFixture()
    vi.stubEnv('DEEPSEEK_API_KEY', 'unit-test-placeholder')
    const id = consentFixture('STYLE_AI_SUMMARY')
    const input = { text: '中大珠海自然妆', config: { areas: [{ id: 'sysu-zhuhai', name: '中大珠海', shortName: '中大珠海', enabled: true }], styleTags: ['日常妆'], sceneTags: ['日常'] }, useAi: true }
    const transport = vi.fn(async () => { throw new Error('provider unavailable') })
    vi.stubGlobal('fetch', transport)
    expect((await assistant({ action: 'parse', payload: input }, {})).ok).toBe(false)
    await call(legalMain, 'withdraw', { id })
    expect((await assistant({ action: 'parse', payload: { ...input, consentReceiptId: id } }, {})).ok).toBe(false)
    const next = consentFixture('STYLE_AI_SUMMARY')
    process.env.LEGAL_AI_DATA_REGION = ''
    expect((await assistant({ action: 'parse', payload: { ...input, consentReceiptId: next } }, {})).ok).toBe(false)
    expect(transport).not.toHaveBeenCalled()
    process.env.LEGAL_AI_DATA_REGION = 'CN'
    expect((await assistant({ action: 'parse', payload: { ...input, consentReceiptId: next } }, {})).ok).toBe(true)
    expect(transport).toHaveBeenCalledTimes(1)
  })
})

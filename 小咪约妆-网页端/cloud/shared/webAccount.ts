import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { AccountStatus, ErrorCode, UserRole, type AuthSession, type SessionUser } from '@makeup-tool/contracts'
import { accountRole, hasVerifiedEmail, hasVerifiedIdentity, hasVerifiedPhone } from './accountRole'
import { AppError, currentIdentity, currentUser, db, sessionUser, webBindingId, type CloudUser, type TransactionRef } from './runtime'
import { optionalDocument } from './schedule'
import { normalizePhone, verifyWebEmail, verifyWebPhone } from './webIdentity'
import { recordMetric } from './analytics'

const active = (user: CloudUser) => ['ACTIVE', 'NORMAL'].includes(user.status)
const phoneKey = (phone: string) => createHash('sha256').update(phone).digest('hex')
interface PhoneChange {
  userId: string; uid: string; previousPhone: string; previousBoundAt: string; phone: string
  challengeHash: string; createdAt: string; expiresAt: string; completedAt?: string
}

async function assertAvailablePhone(transaction: TransactionRef, phone: string, userId: string): Promise<void> {
  const binding = await optionalDocument<{ userId: string }>(transaction.collection('phoneBindings').doc(phoneKey(phone)))
  const owners = (await transaction.collection('users').where({ phone }).limit(100).get()).data as CloudUser[]
  if ((binding && binding.userId !== userId) || owners.length >= 100 || owners.some((owner) => hasVerifiedPhone(owner) && (owner.id || owner._id) !== userId)) {
    throw new AppError(ErrorCode.PERMISSION_DENIED, '该手机号已关联其他账号，请使用其他号码或联系管理团队')
  }
}

/** Capture the old, verified identity before the platform changes its PHONE
 * directory. A subsequent rebind cannot choose a different business account. */
export async function prepareWebPhoneChange(payload: Record<string, unknown>): Promise<{ challenge: string; expiresAt: string }> {
  const identity = await currentIdentity()
  if (identity.kind !== 'web' || identity.anonymous || !identity.uid) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先登录网页版账号')
  const user = await currentUser()
  const phone = normalizePhone(payload.phone)
  if (phone === user.phone) throw new AppError(ErrorCode.VALIDATION_ERROR, '新手机号与当前号码相同')
  const challenge = randomBytes(32).toString('hex')
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString()
  await db.runTransaction(async (transaction) => {
    const ref = transaction.collection('webPhoneChanges').doc(webBindingId(identity.uid!))
    const previous = await optionalDocument<PhoneChange>(ref)
    if (previous && !previous.completedAt && Date.parse(previous.createdAt) > now.getTime() - 60_000) throw new AppError(ErrorCode.VALIDATION_ERROR, '请稍后再获取换绑验证码')
    const latest = await optionalDocument<CloudUser>(transaction.collection('users').doc(user._id || user.id))
    if (!latest || !active(latest) || latest.cloudbaseUid !== identity.uid || !hasVerifiedIdentity(latest) || latest.phone !== user.phone || latest.phoneBoundAt !== user.phoneBoundAt || latest.email !== user.email || latest.emailBoundAt !== user.emailBoundAt) throw new AppError(ErrorCode.AUTH_REQUIRED, '账号状态已变化，请重新登录')
    await assertAvailablePhone(transaction, phone, user.id)
    await ref.set({ data: { userId: user.id, uid: identity.uid!, previousPhone: user.phone || '', previousBoundAt: user.phoneBoundAt || '', phone, challengeHash: phoneKey(challenge), createdAt: now.toISOString(), expiresAt } })
  })
  return { challenge, expiresAt }
}

/** The OTP is verified by CloudBase, not by this endpoint. The directory must
 * now assign the new PHONE identity to the original runtime UID. */
export async function rebindWebPhone(payload: Record<string, unknown>): Promise<SessionUser> {
  const identity = await currentIdentity()
  if (identity.kind !== 'web' || identity.anonymous || !identity.uid) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先登录网页版账号')
  const uid = identity.uid
  const phone = await verifyWebPhone(uid, payload.phone)
  if (typeof payload.challenge !== 'string' || !/^[a-f0-9]{64}$/.test(payload.challenge)) throw new AppError(ErrorCode.PERMISSION_DENIED, '换绑凭证失效，请重新获取验证码')
  return sessionUser(await completePhoneChange(uid, phone, phoneKey(payload.challenge), true), true)
}

async function completePhoneChange(uid: string, phone: string, hash: string, enforceExpiry: boolean): Promise<CloudUser> {
  const time = new Date().toISOString()
  return db.runTransaction(async (transaction) => {
    const changeRef = transaction.collection('webPhoneChanges').doc(webBindingId(uid))
    const pending = await optionalDocument<PhoneChange>(changeRef)
    if (!pending || pending.uid !== uid || pending.phone !== phone || (enforceExpiry && Date.parse(pending.expiresAt) <= Date.now()) || pending.challengeHash.length !== hash.length || !timingSafeEqual(Buffer.from(pending.challengeHash), Buffer.from(hash))) throw new AppError(ErrorCode.PERMISSION_DENIED, '换绑凭证失效，请重新获取验证码')
    const identityBinding = await optionalDocument<{ userId: string }>(transaction.collection('webIdentityBindings').doc(webBindingId(uid)))
    if (identityBinding?.userId !== pending.userId) throw new AppError(ErrorCode.PERMISSION_DENIED, '身份关联已变化，请联系管理团队')
    const matches = (await transaction.collection('users').where({ id: pending.userId }).limit(2).get()).data as CloudUser[]
    const latest = matches[0]
    if (matches.length !== 1 || !latest || !active(latest) || latest.cloudbaseUid !== uid) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已停用或身份已变化')
    if (hasVerifiedEmail(latest)) await verifyWebEmail(uid, latest.email)
    // Safe retry when the server committed but the browser missed its reply.
    if (pending.completedAt && latest.phone === phone && latest.phoneBoundAt === pending.completedAt) return latest
    if (pending.completedAt || (latest.phone || '') !== pending.previousPhone || (latest.phoneBoundAt || '') !== pending.previousBoundAt) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号号码已变化，请重新登录核对')
    await assertAvailablePhone(transaction, phone, latest.id)
    const oldRef = pending.previousPhone ? transaction.collection('phoneBindings').doc(phoneKey(pending.previousPhone)) : undefined
    const oldBinding = oldRef ? await optionalDocument<{ userId: string }>(oldRef) : undefined
    const next = { ...latest, phone, phoneBoundAt: time }
    next.role = accountRole(next)
    if (oldBinding?.userId === latest.id) await oldRef!.remove()
    await transaction.collection('phoneBindings').doc(phoneKey(phone)).set({ data: { userId: latest.id, updatedAt: time } })
    await transaction.collection('users').doc(latest._id || latest.id).update({ data: { phone, phoneBoundAt: time, role: next.role } })
    await changeRef.update({ data: { completedAt: time } })
    return next
  })
}

export async function webLogin(payload: Record<string, unknown>): Promise<AuthSession> {
  if (payload.method === 'email') return webEmailLogin(payload)
  if (payload.method !== undefined && payload.method !== 'phone') throw new AppError(ErrorCode.VALIDATION_ERROR, '登录方式不正确')
  const identity = await currentIdentity()
  if (identity.kind !== 'web' || identity.anonymous || !identity.uid) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先通过手机验证码验证')
  if (![UserRole.CONSUMER, UserRole.PUBLISHER].includes(payload.role as UserRole)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请选择消费者端或化妆师端')
  const uid = identity.uid
  const phone = await verifyWebPhone(uid, payload.phone)
  // CloudBase may finish its OTP update while our database is unavailable.
  // Logging in with that verified new number resumes only the preflight that
  // was captured under this exact UID and original account; no supplied userID
  // or phone alone can transfer historical data.
  const interrupted = await optionalDocument<PhoneChange>(db.collection('webPhoneChanges').doc(webBindingId(uid)))
  if (interrupted && !interrupted.completedAt && interrupted.uid === uid && interrupted.phone === phone) {
    await completePhoneChange(uid, phone, interrupted.challengeHash, false)
  }
  const phoneId = createHash('sha256').update(phone).digest('hex')
  const identityId = webBindingId(uid)
  const time = new Date().toISOString()
  let registered = false
  const user = await db.runTransaction(async (transaction) => {
    const identityRef = transaction.collection('webIdentityBindings').doc(identityId)
    const phoneRef = transaction.collection('phoneBindings').doc(phoneId)
    const identityBinding = await optionalDocument<{ userId: string }>(identityRef)
    const phoneBinding = await optionalDocument<{ userId: string }>(phoneRef)
    // Older miniapp accounts may predate the unique phone index. Retain their
    // original ID; all appointments/profile/work relationships then stay intact.
    const legacy = (await transaction.collection('users').where({ phone }).limit(100).get()).data as CloudUser[]
    const owners = legacy.filter(hasVerifiedPhone)
    const ownerIds = new Set(owners.map((value) => value.id || value._id || ''))
    if (ownerIds.size > 1 || legacy.length >= 100) throw new AppError(ErrorCode.PERMISSION_DENIED, '该手机号存在历史账号冲突，请联系管理团队保留原资料')
    const legacyOwner = owners[0]
    const ids = [identityBinding?.userId, phoneBinding?.userId, legacyOwner?.id || legacyOwner?._id].filter(Boolean)
    if (new Set(ids).size > 1) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号关联存在冲突，请联系管理团队')
    const id = ids[0] || `web-${identityId.slice(0, 32)}`
    const userRef = transaction.collection('users').doc(legacyOwner?._id || id)
    const existing = await optionalDocument<CloudUser>(userRef)
    if (ids.length && !existing) throw new AppError(ErrorCode.PERMISSION_DENIED, '原账号记录缺失，请联系管理团队恢复')
    if (existing && (!active(existing) || (existing.cloudbaseUid && existing.cloudbaseUid !== uid))) throw new AppError(ErrorCode.PERMISSION_DENIED, '原账号已停用或已关联其他网页身份，请联系管理团队')
    if (existing?.phone && existing.phone !== phone) throw new AppError(ErrorCode.PERMISSION_DENIED, '身份关联手机号已变化，请联系管理团队核验')
    if (existing && hasVerifiedEmail(existing)) await verifyWebEmail(uid, existing.email)
    const next: CloudUser = { ...(existing || { id, openid: `web:${uid}`, createdAt: time }), id, cloudbaseUid: uid, phone, phoneBoundAt: existing?.phoneBoundAt || time, status: AccountStatus.ACTIVE, lastLoginAt: time, role: payload.role as UserRole.CONSUMER | UserRole.PUBLISHER }
    next.role = accountRole(next, payload.role as UserRole.CONSUMER | UserRole.PUBLISHER)
    const { _id, ...persisted } = next
    await userRef.set({ data: persisted as unknown as Record<string, unknown> })
    await identityRef.set({ data: { userId: id, uid, updatedAt: time } })
    await phoneRef.set({ data: { userId: id, updatedAt: time } })
    registered = !existing
    return next
  })
  if (registered) await recordMetric('registration', user.id, user.id)
  return { token: 'cloud-session', user: sessionUser(user, true) }
}

async function webEmailLogin(payload: Record<string, unknown>): Promise<AuthSession> {
  const identity = await currentIdentity()
  if (identity.kind !== 'web' || identity.anonymous || !identity.uid) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先通过邮箱验证码验证')
  if (![UserRole.CONSUMER, UserRole.PUBLISHER].includes(payload.role as UserRole)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请选择消费者端或化妆师端')
  const uid = identity.uid
  const email = await verifyWebEmail(uid, payload.email)
  const identityId = webBindingId(uid), emailId = phoneKey(email), time = new Date().toISOString()
  let registered = false
  const user = await db.runTransaction(async (transaction) => {
    const identityRef = transaction.collection('webIdentityBindings').doc(identityId)
    const emailRef = transaction.collection('emailBindings').doc(emailId)
    const identityBinding = await optionalDocument<{ userId: string }>(identityRef)
    const emailBinding = await optionalDocument<{ userId: string; uid: string }>(emailRef)
    // No phone supplied with an email login is consulted. Only the verified
    // EMAIL directory and an existing binding for this exact runtime UID can
    // identify the original account; email alone cannot link a WeChat profile.
    const legacy = (await transaction.collection('users').where({ email }).limit(100).get()).data as CloudUser[]
    const owners = legacy.filter(hasVerifiedEmail)
    const ownerIds = new Set(owners.map((value) => value.id || value._id || ''))
    if (owners.some((owner) => owner.cloudbaseUid !== uid) || ownerIds.size > 1 || legacy.length >= 100 || (emailBinding && emailBinding.uid !== uid)) throw new AppError(ErrorCode.PERMISSION_DENIED, '邮箱关联存在冲突，请联系管理团队')
    const ids = [identityBinding?.userId, emailBinding?.userId, owners[0]?.id || owners[0]?._id].filter(Boolean)
    if (new Set(ids).size > 1) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号关联存在冲突，请联系管理团队')
    const id = ids[0] || `web-${identityId.slice(0, 32)}`
    const matches = ids.length ? (await transaction.collection('users').where({ id }).limit(2).get()).data as CloudUser[] : []
    if (ids.length && matches.length !== 1) throw new AppError(ErrorCode.PERMISSION_DENIED, '原账号记录缺失或冲突，请联系管理团队')
    const existing = matches[0]
    if (existing && (!active(existing) || existing.cloudbaseUid !== uid || (existing.email && existing.email !== email))) throw new AppError(ErrorCode.PERMISSION_DENIED, '原账号已停用或身份关联已变化，请联系管理团队')
    if (existing && hasVerifiedPhone(existing)) await verifyWebPhone(uid, existing.phone)
    const next: CloudUser = { ...(existing || { id, openid: `web:${uid}`, createdAt: time }), id, cloudbaseUid: uid, email, emailBoundAt: existing?.emailBoundAt || time, status: AccountStatus.ACTIVE, lastLoginAt: time, role: payload.role as UserRole.CONSUMER | UserRole.PUBLISHER }
    next.role = accountRole(next, payload.role as UserRole.CONSUMER | UserRole.PUBLISHER)
    const { _id, ...persisted } = next
    await transaction.collection('users').doc(existing?._id || id).set({ data: persisted as unknown as Record<string, unknown> })
    await identityRef.set({ data: { userId: id, uid, updatedAt: time } })
    await emailRef.set({ data: { userId: id, uid, updatedAt: time } })
    registered = !existing
    return next
  })
  if (registered) await recordMetric('registration', user.id, user.id)
  return { token: 'cloud-session', user: sessionUser(user, true) }
}

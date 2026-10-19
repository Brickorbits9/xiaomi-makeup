import { createHash } from 'node:crypto'
import cloud from 'wx-server-sdk'
import { AccountStatus, ErrorCode, UserRole } from '@makeup-tool/contracts'
import { normalizePersonalProfileInput } from '@makeup-tool/validation'
import { findOne } from '../../repositories/collections'
import { AppError, createMain, currentIdentity, currentUser, db, requireVerifiedIdentity, sessionUser, stringField, wxContext, type CloudUser } from '../../shared/runtime'
import { optionalDocument } from '../../shared/schedule'
import { accountRole, hasVerifiedPhone } from '../../shared/accountRole'
import { prepareWebPhoneChange, rebindWebPhone, webLogin } from '../../shared/webAccount'
import { assertOwnedImage, resolveImages, uploadImage } from '../../shared/media'

function wechatUser(user: CloudUser): CloudUser { const { cloudbaseUid: _webUid, ...native } = user; return native }
function allowedRole(openid: string, requested: unknown, existing?: CloudUser): UserRole {
  const identity = existing ? (openid ? wechatUser(existing) : existing) : { openid }
  if (accountRole(identity) === UserRole.ADMIN) return UserRole.ADMIN
  if (requested === UserRole.ADMIN) throw new AppError(ErrorCode.PERMISSION_DENIED, '管理团队身份需由平台授权')
  if (requested !== undefined && ![UserRole.CONSUMER, UserRole.PUBLISHER].includes(requested as UserRole)) throw new AppError(ErrorCode.VALIDATION_ERROR, '登录身份不正确')
  return accountRole(identity, requested as UserRole.CONSUMER | UserRole.PUBLISHER | undefined)
}

export const main = createMain(async (action, payload) => {
  if (action === 'webLogin') return webLogin(payload)
  if (action === 'prepareWebPhoneChange') return prepareWebPhoneChange(payload)
  if (action === 'rebindWebPhone') return rebindWebPhone(payload)
  if (action === 'uploadImage') return uploadImage(payload)
  if (action === 'resolveImages') return resolveImages(payload)
  if (action === 'switchRole') {
    const user = await currentUser()
    if ((await currentIdentity()).kind === 'web') {
      requireVerifiedIdentity(user)
      const role = allowedRole('', payload.role, user)
      const updated = await db.runTransaction(async (transaction) => {
        const ref = transaction.collection('users').doc(user._id || user.id)
        const latest = (await ref.get()).data as CloudUser
        if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.cloudbaseUid !== user.cloudbaseUid) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号状态已变化，请重新登录')
        await ref.update({ data: { role: allowedRole('', payload.role, latest) } })
        return { ...latest, role }
      })
      return sessionUser(updated, true)
    }
  }
  if (action === 'me') return sessionUser(await currentUser(), true)
  if (action === 'saveProfile') {
    const user = await currentUser()
    requireVerifiedIdentity(user)
    let input
    try { input = normalizePersonalProfileInput(payload) }
    catch (error) { throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '个人资料格式不正确') }
    // Web storage is private. Existing miniapp photos are retained unchanged;
    // replacing one requires an upload owned by the current business account.
    await assertOwnedImage(user, input.avatar, user.personalProfile?.avatar ? [user.personalProfile.avatar] : [])
    const personalProfile = { ...input, updatedAt: new Date().toISOString() }
    const updated = await db.runTransaction(async (transaction) => {
      const ref = transaction.collection('users').doc(user._id || user.id)
      const latest = (await ref.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.openid !== user.openid) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号状态已变化，请重新登录')
      requireVerifiedIdentity(latest)
      await ref.update({ data: { personalProfile } })
      return { ...latest, id: latest.id || latest._id || '', personalProfile }
    })
    return sessionUser(user.cloudbaseUid ? updated : wechatUser(updated), true)
  }
  if (action === 'bindPhone') {
    const user = await currentUser()
    const code = stringField(payload, 'code')
    const expectedPhone = stringField(payload, 'expectedPhone', false)
    if (code.length > 512) throw new AppError(ErrorCode.VALIDATION_ERROR, '手机号授权凭证不正确')
    if (expectedPhone && !/^1[3-9]\d{9}$/.test(expectedPhone)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请输入正确的手机号码')
    let verified
    try { verified = await cloud.openapi.phonenumber.getPhoneNumber({ code }) }
    catch { throw new AppError(ErrorCode.VALIDATION_ERROR, '微信手机号授权失效，请重新授权') }
    const info = verified.phoneInfo || verified.phone_info
    const phone = info?.purePhoneNumber || info?.phoneNumber
    const { APPID } = wxContext()
    if ((verified.errCode ?? verified.errcode ?? 0) !== 0 || !phone || !/^1[3-9]\d{9}$/.test(phone) || (info?.countryCode && info.countryCode !== '86') || !APPID || APPID !== info?.watermark?.appid) throw new AppError(ErrorCode.VALIDATION_ERROR, '微信手机号验证未通过，请重新授权')
    if (expectedPhone && expectedPhone !== phone) throw new AppError(ErrorCode.VALIDATION_ERROR, '授权手机号与填写的号码不一致，请重新选择')
    // Older verified accounts may predate phoneBindings; do not silently transfer their phone.
    const legacyOwners = (await db.collection('users').where({ phone }).limit(100).get()).data as CloudUser[]
    if (legacyOwners.some((owner) => hasVerifiedPhone(owner) && (owner.id || owner._id) !== user.id)) throw new AppError(ErrorCode.PERMISSION_DENIED, '该手机号已绑定其他微信账号，请联系管理团队')
    const phoneBoundAt = new Date().toISOString()
    const bindingId = createHash('sha256').update(phone).digest('hex')
    const updated = await db.runTransaction(async (transaction) => {
      const binding = transaction.collection('phoneBindings').doc(bindingId)
      const previous = await optionalDocument<{ userId: string }>(binding)
      if (previous && previous.userId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '该手机号已绑定其他微信账号，请联系管理团队')
      const ref = transaction.collection('users').doc(user._id || user.id)
      const latest = (await ref.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.openid !== user.openid) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用或身份已变化')
      if (latest.phone && latest.phone !== phone) {
        const oldBinding = transaction.collection('phoneBindings').doc(createHash('sha256').update(latest.phone).digest('hex'))
        const oldOwner = await optionalDocument<{ userId: string }>(oldBinding)
        if (oldOwner?.userId === user.id) await oldBinding.remove()
      }
      await binding.set({ data: { userId: user.id, updatedAt: phoneBoundAt } })
      const role = allowedRole(user.openid, undefined, { ...latest, phone, phoneBoundAt })
      await ref.update({ data: { phone, phoneBoundAt, role } })
      return { ...latest, id: latest.id || latest._id || '', phone, phoneBoundAt, role }
    })
    return sessionUser(wechatUser(updated), true)
  }
  if (!['login', 'loginPublisher', 'switchRole'].includes(action)) throw new AppError(ErrorCode.VALIDATION_ERROR, '登录操作不正确')
  const { OPENID } = wxContext()
  const existing = await findOne<CloudUser>('users', { openid: OPENID })
  if (existing && !['ACTIVE', 'NORMAL'].includes(existing.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用')
  if (action === 'switchRole' && !existing) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先使用微信登录')
  if (action === 'switchRole' && existing) requireVerifiedIdentity(existing)
  const role = allowedRole(OPENID, action === 'loginPublisher' ? UserRole.PUBLISHER : payload.role, existing)
  const lastLoginAt = new Date().toISOString()
  if (existing) {
    const updated = await db.runTransaction(async (transaction) => {
      const ref = transaction.collection('users').doc(existing._id || existing.id)
      const latest = (await ref.get()).data as CloudUser
      if (!['ACTIVE', 'NORMAL'].includes(latest.status) || latest.openid !== OPENID) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用或身份已变化')
      if (action === 'switchRole') requireVerifiedIdentity(latest)
      const latestRole = allowedRole(OPENID, action === 'loginPublisher' ? UserRole.PUBLISHER : payload.role, latest)
      await ref.update({ data: { role: latestRole, status: AccountStatus.ACTIVE, lastLoginAt } })
      return { ...latest, id: latest.id || latest._id || '', role: latestRole, lastLoginAt }
    })
    return action === 'switchRole' ? sessionUser(wechatUser(updated), true) : { token: 'cloud-session', user: sessionUser(wechatUser(updated), true) }
  }
  const id = `user-${createHash('sha256').update(OPENID).digest('hex').slice(0, 32)}`
  const user: CloudUser = { id, openid: OPENID, role, status: AccountStatus.ACTIVE, createdAt: lastLoginAt, lastLoginAt }
  const created = await db.runTransaction(async (transaction) => {
    const ref = transaction.collection('users').doc(id)
    const latest = await optionalDocument<CloudUser>(ref)
    if (latest) {
      if (latest.openid !== OPENID || !['ACTIVE', 'NORMAL'].includes(latest.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号无法登录，请联系管理团队')
      const latestRole = allowedRole(OPENID, action === 'loginPublisher' ? UserRole.PUBLISHER : payload.role, latest)
      await ref.update({ data: { role: latestRole, lastLoginAt } })
      return { ...latest, role: latestRole, lastLoginAt }
    }
    await ref.set({ data: user as unknown as Record<string, unknown> }); return user
  })
  return { token: 'cloud-session', user: sessionUser(wechatUser(created), true) }
})

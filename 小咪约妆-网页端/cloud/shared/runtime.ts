import cloud from 'wx-server-sdk'
import { AccountStatus, ErrorCode, UserRole, type ApiResult, type Id, type PersonalProfile, type SessionUser } from '@makeup-tool/contracts'
import { accountRole, hasVerifiedEmail, hasVerifiedIdentity, hasVerifiedPhone } from './accountRole'
import { createHash } from 'node:crypto'
import { trustedWebCaller, verifyWebEmail, verifyWebPhone } from './webIdentity'
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
export interface FunctionEvent { action?: unknown; payload?: unknown }
export interface FunctionContext { requestId?: string }
export interface CloudResult<T = unknown> { data: T }
export interface QueryRef { where(query: Record<string, unknown>): QueryRef; orderBy(field: string, direction: 'asc' | 'desc'): QueryRef; limit(value: number): QueryRef; skip(value: number): QueryRef; get(): Promise<CloudResult<unknown[]>>; add(input: { data: Record<string, unknown> }): Promise<CloudResult<{ _id: string }>>; update(input: { data: Record<string, unknown> }): Promise<CloudResult<unknown>>; doc(id: string): DocumentRef }
export interface DocumentRef { get(): Promise<CloudResult<unknown>>; update(input: { data: Record<string, unknown> }): Promise<CloudResult<unknown>>; set(input: { data: Record<string, unknown> }): Promise<CloudResult<unknown>>; remove(): Promise<CloudResult<unknown>> }
export interface TransactionRef { collection(name: string): QueryRef }
export interface CloudDb { collection(name: string): QueryRef; runTransaction<T>(handler: (transaction: TransactionRef) => Promise<T>): Promise<T>; command: { inc(value: number): unknown } }
export interface CloudUser { _id?: string; id: string; openid: string; cloudbaseUid?: string; role: UserRole; status: 'ACTIVE' | 'DISABLED' | 'NORMAL' | 'FROZEN' | 'DEACTIVATED'; createdAt: string; phone?: string; phoneBoundAt?: string; email?: string; emailBoundAt?: string; lastLoginAt?: string; disabledReason?: string; personalProfile?: PersonalProfile }
export const db = cloud.database() as unknown as CloudDb
export class AppError extends Error { constructor(public readonly code: ErrorCode, message: string, public readonly details?: unknown) { super(message); this.name = 'AppError' } }
export function requestId(context: FunctionContext): string { return context.requestId || `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
export function ok<T>(data: T, id: string): ApiResult<T> { return { ok: true, data, requestId: id } }
export function fail(error: unknown, id: string): ApiResult<never> { if (error instanceof AppError) return { ok: false, error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) }, requestId: id }; const message = error instanceof Error ? error.message : 'unknown'; console.error(JSON.stringify({ requestId: id, level: 'error', message })); return { ok: false, error: { code: ErrorCode.NETWORK_ERROR, message: '服务暂不可用，请稍后重试' }, requestId: id } }
export function objectPayload(payload: unknown): Record<string, unknown> { if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请求参数格式不正确'); return payload as Record<string, unknown> }
export function stringField(payload: Record<string, unknown>, field: string, required = true): string { const value = payload[field]; if ((value === undefined || value === null) && !required) return ''; if (typeof value !== 'string' || (required && !value.trim())) throw new AppError(ErrorCode.VALIDATION_ERROR, `${field} 参数不正确`); return value.trim() }
export function wxContext(): { OPENID: string; APPID?: string } { const value = cloud.getWXContext() as unknown as { OPENID?: unknown; APPID?: unknown }; if (typeof value.OPENID !== 'string' || !value.OPENID) throw new AppError(ErrorCode.AUTH_REQUIRED, '无法获取微信登录身份'); return { OPENID: value.OPENID, ...(typeof value.APPID === 'string' ? { APPID: value.APPID } : {}) } }
export interface RequestIdentity { kind: 'wechat' | 'web'; subject: string; uid?: string; openid?: string; anonymous: boolean }
export function webBindingId(uid: string): string { return createHash('sha256').update(`cloudbase:${uid}`).digest('hex') }
export async function currentIdentity(): Promise<RequestIdentity> {
  const wxValue = cloud.getWXContext() as { OPENID?: unknown }
  if (typeof wxValue.OPENID === 'string' && wxValue.OPENID) return { kind: 'wechat', subject: `wechat:${wxValue.OPENID}`, openid: wxValue.OPENID, anonymous: false }
  const web = trustedWebCaller()
  if (!web) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先登录')
  return { kind: 'web', subject: `cloudbase:${web.uid}`, uid: web.uid, anonymous: web.anonymous }
}
export async function identitySubject(): Promise<string> { return (await currentIdentity()).subject }
export async function currentUser(): Promise<CloudUser> {
  const identity = await currentIdentity()
  if (identity.anonymous) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先注册登录')
  let query: Record<string, unknown>
  if (identity.kind === 'wechat') query = { openid: identity.openid }
  else {
    let binding: { userId?: unknown } | undefined
    try { binding = (await db.collection('webIdentityBindings').doc(webBindingId(identity.uid!)).get()).data as typeof binding }
    catch (error) { if (!(error instanceof Error && /document with _id .+ does not exist/.test(error.message))) throw error }
    if (!binding || typeof binding.userId !== 'string') throw new AppError(ErrorCode.AUTH_REQUIRED, '请完成账号注册登录')
    query = { id: binding.userId }
  }
  const response = await db.collection('users').where(query).limit(1).get()
  const user = response.data[0] as CloudUser | undefined
  if (!user) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先登录')
  if (!['ACTIVE', 'NORMAL'].includes(user.status)) throw new AppError(ErrorCode.PERMISSION_DENIED, '账号已被停用')
  if (![UserRole.ADMIN, UserRole.PUBLISHER, UserRole.CONSUMER].includes(user.role)) throw new AppError(ErrorCode.AUTH_REQUIRED, '登录身份已变化，请重新登录')
  if (identity.kind === 'web') {
    if (user.cloudbaseUid !== identity.uid || !hasVerifiedIdentity(user)) throw new AppError(ErrorCode.AUTH_REQUIRED, '身份关联已变化，请重新登录')
    if (hasVerifiedEmail(user)) await verifyWebEmail(identity.uid!, user.email)
    if (hasVerifiedPhone(user)) await verifyWebPhone(identity.uid!, user.phone)
    return { ...user, id: user.id || user._id || '', role: accountRole(user) }
  }
  // A linked old WeChat identity is not a trusted browser UID. Its permissions
  // continue to follow the original verified-phone/OpenID policy.
  const { cloudbaseUid: _webUid, ...wechatUser } = user
  return { ...wechatUser, id: user.id || user._id || '', role: accountRole(wechatUser) }
}
export async function requireRole(role: UserRole): Promise<CloudUser> { const user = await currentUser(); if (user.role !== role) throw new AppError(ErrorCode.PERMISSION_DENIED, '当前身份无权执行此操作'); return user }
export function requireBoundPhone(user: CloudUser): void { if (!hasVerifiedPhone(user)) throw new AppError(ErrorCode.PERMISSION_DENIED, '请先验证绑定手机号'); }
export function requireVerifiedIdentity(user: CloudUser): void { if (!hasVerifiedIdentity(user)) throw new AppError(ErrorCode.PERMISSION_DENIED, '请先验证邮箱或绑定手机号'); }
function maskedEmail(email: string): string { const [name, domain] = email.split('@'); return `${name!.slice(0, 2)}***@${domain}` }
export function sessionUser(user: CloudUser, includePersonalProfile = false): SessionUser { return { id: user.id || user._id || '', role: accountRole(user), status: AccountStatus.ACTIVE, createdAt: user.createdAt, wechatBound: Boolean(user.openid && !/^(mock_|demo_|web:)/.test(user.openid)), phoneBound: hasVerifiedPhone(user), emailBound: hasVerifiedEmail(user), ...(user.phone ? { phoneMasked: `${user.phone.slice(0, 3)}****${user.phone.slice(-4)}` } : {}), ...(hasVerifiedEmail(user) ? { emailMasked: maskedEmail(user.email!) } : {}), ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}), ...(includePersonalProfile && user.personalProfile ? { personalProfile: { ...(user.personalProfile.gender === 'male' || user.personalProfile.gender === 'female' ? { gender: user.personalProfile.gender } : {}), nickname: user.personalProfile.nickname, avatar: user.personalProfile.avatar, bio: user.personalProfile.bio, updatedAt: user.personalProfile.updatedAt } } : {}) } }
export async function audit(actorId: Id, action: string, targetType: string, targetId: Id, reason: string) { await db.collection('moderationActions').add({ data: { adminUserId: actorId, action, targetType, targetId, reason, createdAt: new Date().toISOString() } }) }
export type Handler = (action: string, payload: Record<string, unknown>) => Promise<unknown>
export function createMain(handler: Handler) { return async (event: FunctionEvent, context: FunctionContext) => { const id = requestId(context); try { const action = typeof event.action === 'string' ? event.action : ''; if (!action) throw new AppError(ErrorCode.VALIDATION_ERROR, '缺少 action'); return ok(await handler(action, objectPayload(event.payload ?? {})), id) } catch (error) { return fail(error, id) } } }

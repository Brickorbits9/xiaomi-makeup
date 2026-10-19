import { UserRole } from '@makeup-tool/contracts'

interface RoleIdentity { openid?: string; cloudbaseUid?: string; role?: UserRole; phone?: string; phoneBoundAt?: string; email?: string; emailBoundAt?: string }
export function hasVerifiedPhone(user: RoleIdentity): boolean {
  return Boolean(user.phoneBoundAt && user.phone && /^1[3-9]\d{9}$/.test(user.phone))
}
export function hasVerifiedEmail(user: RoleIdentity): boolean {
  return Boolean(user.emailBoundAt && user.email && user.email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email))
}
export function hasVerifiedIdentity(user: RoleIdentity): boolean { return hasVerifiedPhone(user) || hasVerifiedEmail(user) }
function allowlist(value: string | undefined): Set<string> {
  return new Set((value || '').split(',').map((item) => item.trim()).filter(Boolean))
}

/** Cloud functions must share the same server-only allowlist; stored ADMIN alone grants nothing. */
export function accountRole(user: RoleIdentity, requested?: UserRole.CONSUMER | UserRole.PUBLISHER): UserRole {
  const phones = allowlist(process.env.ADMIN_PHONES)
  const realWechatIdentity = Boolean(user.openid && !/^(mock_|demo_|web:)/.test(user.openid))
  const realWebIdentity = Boolean(user.cloudbaseUid)
  const verifiedAdmin = (realWechatIdentity || realWebIdentity) && hasVerifiedPhone(user) && (
    phones.size ? phones.has(user.phone!) : realWechatIdentity && allowlist(process.env.ADMIN_OPENIDS).has(user.openid!)
  )
  // cloudbaseUid is persisted only from the platform runtime. currentUser also
  // rechecks that UID and the EMAIL directory before this permission is used.
  const verifiedWebAdmin = realWebIdentity && hasVerifiedEmail(user) && allowlist(process.env.ADMIN_WEB_UIDS).has(user.cloudbaseUid!)
  if (verifiedAdmin || verifiedWebAdmin) return UserRole.ADMIN
  if (requested) return requested
  return user.role === UserRole.PUBLISHER ? UserRole.PUBLISHER : UserRole.CONSUMER
}

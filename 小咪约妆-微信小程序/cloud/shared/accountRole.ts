import { UserRole } from '@makeup-tool/contracts'

interface RoleIdentity { openid?: string; role?: UserRole; phone?: string; phoneBoundAt?: string }
export function hasVerifiedPhone(user: RoleIdentity): boolean {
  return Boolean(user.phoneBoundAt && user.phone && /^1[3-9]\d{9}$/.test(user.phone))
}
function allowlist(value: string | undefined): Set<string> {
  return new Set((value || '').split(',').map((item) => item.trim()).filter(Boolean))
}

/** Cloud functions must share the same server-only allowlist; stored ADMIN alone grants nothing. */
export function accountRole(user: RoleIdentity, requested?: UserRole.CONSUMER | UserRole.PUBLISHER): UserRole {
  const phones = allowlist(process.env.ADMIN_PHONES)
  const realWechatIdentity = Boolean(user.openid && !/^(mock_|demo_)/.test(user.openid))
  const verifiedAdmin = realWechatIdentity && hasVerifiedPhone(user) && (
    phones.size ? phones.has(user.phone!) : allowlist(process.env.ADMIN_OPENIDS).has(user.openid!)
  )
  if (verifiedAdmin) return UserRole.ADMIN
  if (requested) return requested
  return user.role === UserRole.PUBLISHER ? UserRole.PUBLISHER : UserRole.CONSUMER
}

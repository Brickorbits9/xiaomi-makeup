import { UserRole } from '@makeup-tool/contracts'
import { env } from '../config/env.js'

interface RoleIdentity { openid?: string; role?: string; phone?: string; phoneVerifiedAt?: Date }
export function hasVerifiedPhone(user: RoleIdentity): boolean {
  return Boolean(user.phoneVerifiedAt && user.phone && /^1[3-9]\d{9}$/.test(user.phone))
}

/** Re-evaluate privileges from server-owned identity on every request, never from a token role. */
export function accountRole(user: RoleIdentity, requested?: 'CONSUMER' | 'PUBLISHER'): UserRole {
  const realWechatIdentity = Boolean(user.openid && !/^(mock_|demo_)/.test(user.openid))
  const verifiedAdmin = realWechatIdentity && hasVerifiedPhone(user) && (
    env.adminPhones.size ? env.adminPhones.has(user.phone!) : env.adminOpenids.has(user.openid!)
  )
  if (verifiedAdmin) return UserRole.ADMIN
  if (requested) return UserRole[requested]
  return ['PUBLISHER', 'ARTIST'].includes(user.role || '') ? UserRole.PUBLISHER : UserRole.CONSUMER
}

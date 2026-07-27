import jwt, { type SignOptions } from 'jsonwebtoken'
import { env } from '../config/env.js'
import { AppError } from './http.js'

export interface AuthClaims {
  sub: string
  kind: 'user' | 'admin'
  role?: 'CONSUMER' | 'ARTIST' | 'ADMIN'
}

export function issueToken(claims: AuthClaims): string {
  const expiresIn = (claims.kind === 'admin' ? env.ADMIN_JWT_EXPIRES_IN : env.JWT_EXPIRES_IN) as NonNullable<SignOptions['expiresIn']>
  const options: SignOptions = { subject: claims.sub, expiresIn }
  return jwt.sign({ kind: claims.kind, role: claims.role }, env.JWT_SECRET, options)
}

export function verifyToken(token: string): AuthClaims {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET)
    if (typeof decoded === 'string' || !decoded.sub || (decoded.kind !== 'user' && decoded.kind !== 'admin')) throw new Error('invalid claims')
    return { sub: decoded.sub, kind: decoded.kind, ...(decoded.role ? { role: decoded.role } : {}) }
  } catch {
    throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效，请重新登录')
  }
}

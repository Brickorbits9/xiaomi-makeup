import jwt, { type SignOptions } from 'jsonwebtoken'
import { env } from '../config/env.js'
import { AppError } from './http.js'
export interface AuthClaims { sub: string; kind: 'user'; role: 'CONSUMER' | 'PUBLISHER' | 'ADMIN' }
export function issueToken(claims: AuthClaims): string { const options: SignOptions = { subject: claims.sub, expiresIn: env.JWT_EXPIRES_IN as NonNullable<SignOptions['expiresIn']> }; return jwt.sign({ kind: claims.kind, role: claims.role }, env.JWT_SECRET, options) }
export function verifyToken(token: string): AuthClaims { try { const decoded = jwt.verify(token, env.JWT_SECRET); if (typeof decoded === 'string' || !decoded.sub || decoded.kind !== 'user' || !['CONSUMER', 'PUBLISHER', 'ADMIN'].includes(String(decoded.role))) throw new Error('invalid claims'); return { sub: decoded.sub, kind: 'user', role: decoded.role as AuthClaims['role'] } } catch { throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效，请重新登录') } }

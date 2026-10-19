import type { NextFunction, Request, Response } from 'express'
import { UserModel } from '../models/User.js'
import { AppError } from '../lib/http.js'
import { verifyToken } from '../lib/tokens.js'
import { accountRole, hasVerifiedPhone } from '../lib/accountRole.js'
function bearer(req: Request): string { const header = req.header('authorization'); if (!header?.startsWith('Bearer ')) throw new AppError(401, 'AUTH_REQUIRED', '请先登录'); return header.slice(7) }
export async function requireUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const claims = verifyToken(bearer(req))
    const user = await UserModel.findById(claims.sub).select('openid role status phone phoneVerifiedAt').lean()
    if (!user || ['DISABLED', 'FROZEN', 'DEACTIVATED'].includes(user.status)) throw new AppError(403, 'ACCOUNT_DISABLED', '账号不可用')
    const role = accountRole(user)
    req.auth = { subject: claims.sub, kind: 'user', role, phoneBound: hasVerifiedPhone(user) }
    next()
  } catch (error) { next(error) }
}
export function requireBoundPhone(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth?.phoneBound) return next(new AppError(403, 'PHONE_BINDING_REQUIRED', '请先授权绑定微信手机号'))
  next()
}
export function requireVerifiedWrite(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  requireBoundPhone(req, res, next)
}
export async function requirePublisher(req: Request, res: Response, next: NextFunction): Promise<void> { await requireUser(req, res, (error?: unknown) => { if (error) return next(error); if (req.auth!.role !== 'PUBLISHER') return next(new AppError(403, 'PUBLISHER_REQUIRED', '请先开通化妆师工作台')); next() }) }
export async function requireAdminUser(req: Request, res: Response, next: NextFunction): Promise<void> { await requireUser(req, res, (error?: unknown) => { if (error) return next(error); if (req.auth?.role !== 'ADMIN') return next(new AppError(403, 'PERMISSION_DENIED', '当前账号没有审核权限')); next() }) }

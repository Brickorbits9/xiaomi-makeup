import type { NextFunction, Request, Response } from 'express'
import { AdminModel } from '../models/Admin.js'
import { UserModel } from '../models/User.js'
import { AppError } from '../lib/http.js'
import { verifyToken } from '../lib/tokens.js'

function bearer(req: Request): string {
  const header = req.header('authorization')
  if (!header?.startsWith('Bearer ')) throw new AppError(401, 'AUTH_REQUIRED', '请先登录')
  return header.slice(7)
}

export async function requireUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const claims = verifyToken(bearer(req))
    if (claims.kind !== 'user') throw new AppError(403, 'PERMISSION_DENIED', '当前凭证不能访问用户接口')
    const user = await UserModel.findById(claims.sub).select('role status').lean()
    if (!user || user.status === 'DEACTIVATED') throw new AppError(401, 'AUTH_REQUIRED', '账号不存在或已注销')
    if (user.status === 'FROZEN') throw new AppError(403, 'ACCOUNT_FROZEN', '账号已被冻结')
    req.auth = { subject: claims.sub, kind: 'user', role: user.role }
    next()
  } catch (error) { next(error) }
}

export async function requireArtist(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireUser(req, res, (error?: unknown) => {
    if (error) return next(error)
    if (req.auth?.role !== 'ARTIST') return next(new AppError(403, 'ARTIST_REQUIRED', '仅已认证化妆师可以执行此操作'))
    next()
  })
}

export async function requireAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const claims = verifyToken(bearer(req))
    if (claims.kind !== 'admin') throw new AppError(403, 'PERMISSION_DENIED', '当前凭证不能访问管理接口')
    const admin = await AdminModel.findById(claims.sub).select('status').lean()
    if (!admin || admin.status !== 'ACTIVE') throw new AppError(401, 'AUTH_REQUIRED', '管理员账号不可用')
    req.auth = { subject: claims.sub, kind: 'admin', role: 'ADMIN' }
    next()
  } catch (error) { next(error) }
}

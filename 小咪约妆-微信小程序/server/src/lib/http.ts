import { randomUUID } from 'node:crypto'
import { MulterError } from 'multer'
import type { NextFunction, Request, Response } from 'express'

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
  }
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  req.requestId = req.header('x-request-id') || randomUUID()
  res.setHeader('x-request-id', req.requestId)
  next()
}

export function sendData<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({ success: true, data, requestId: res.req.requestId })
}

export function routeParam(req: Request, key: string): string {
  const value = req.params[key]
  if (typeof value !== 'string' || !value) throw new AppError(404, 'NOT_FOUND', '记录不存在')
  return value
}

export function asyncHandler<T extends Request>(
  handler: (req: T, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: T, res: Response, next: NextFunction): void => {
    void handler(req, res, next).catch(next)
  }
}

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `接口不存在：${req.method} ${req.path}`))
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const appError = error instanceof AppError ? error : error instanceof MulterError ? new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 422, 'VALIDATION_ERROR', error.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 8MB' : '图片数量或上传格式不正确') : new AppError(500, 'INTERNAL_ERROR', '服务暂时不可用')
  if (!(error instanceof AppError)) console.error(`[${req.requestId}]`, error)
  res.status(appError.statusCode).json({
    success: false,
    error: { code: appError.code, message: appError.message, ...(appError.details === undefined ? {} : { details: appError.details }) },
    requestId: req.requestId,
  })
}

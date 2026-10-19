import type { Request } from 'express'

export function pagination(req: Request): { page: number; pageSize: number; skip: number } {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '20'), 10) || 20))
  return { page, pageSize, skip: (page - 1) * pageSize }
}

export function pageResult<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize }
}

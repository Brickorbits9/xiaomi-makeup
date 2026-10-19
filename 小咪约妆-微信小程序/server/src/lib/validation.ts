import { type ZodType } from 'zod'
import { AppError } from './http.js'

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new AppError(422, 'VALIDATION_ERROR', '提交的数据不完整或格式不正确', result.error.flatten())
  }
  return result.data
}

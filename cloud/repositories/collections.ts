import { ErrorCode } from '@aphro/contracts'
import { AppError, db } from '../shared/runtime'

export async function findOne<T>(collection: string, query: Record<string, unknown>): Promise<T | undefined> {
  const result = await db.collection(collection).where(query).limit(1).get()
  return result.data[0] as T | undefined
}

export async function getById<T>(collection: string, id: string): Promise<T> {
  const result = await db.collection(collection).doc(id).get()
  const data = result.data as T | undefined
  if (!data) throw new AppError(ErrorCode.NOT_FOUND, `${collection} 记录不存在`)
  return data
}

export async function list<T>(collection: string, query: Record<string, unknown>, limit = 30): Promise<T[]> {
  const result = await db.collection(collection).where(query).limit(Math.min(50, Math.max(1, limit))).get()
  return result.data as T[]
}

export async function add<T extends Record<string, unknown>>(collection: string, data: T): Promise<string> {
  const result = await db.collection(collection).add({ data })
  return result.data._id
}


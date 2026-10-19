import { ErrorCode } from '@makeup-tool/contracts'
import { AppError, db } from '../shared/runtime'

export async function findOne<T>(collection: string, query: Record<string, unknown>): Promise<T | undefined> {
  const result = await db.collection(collection).where(query).limit(1).get()
  return result.data[0] as T | undefined
}

export async function getById<T>(collection: string, id: string): Promise<T> {
  let result
  try { result = await db.collection(collection).doc(id).get() }
  catch (error) { if (error instanceof Error && /document.*(?:not exist|not found)|记录不存在/i.test(error.message)) throw new AppError(ErrorCode.NOT_FOUND, `${collection} 记录不存在`); throw error }
  const data = result.data as T | undefined
  if (!data) throw new AppError(ErrorCode.NOT_FOUND, `${collection} 记录不存在`)
  return data
}

/** Protect an admin decision against content edits made after loading its review queue. */
export async function updateUnchanged(collection: string, id: string, previous: { status: string; updatedAt: string }, data: Record<string, unknown>): Promise<void> {
  await db.runTransaction(async (transaction) => {
    const ref = transaction.collection(collection).doc(id)
    const result = await ref.get()
    const current = result.data as { status?: string; updatedAt?: string } | undefined
    if (!current || current.status !== previous.status || current.updatedAt !== previous.updatedAt) throw new AppError(ErrorCode.VALIDATION_ERROR, '内容状态已变化，请刷新审核队列')
    await ref.update({ data })
  })
}

export async function list<T>(collection: string, query: Record<string, unknown>, limit = 30): Promise<T[]> {
  const result = await db.collection(collection).where(query).limit(Math.min(50, Math.max(1, limit))).get()
  return result.data as T[]
}

/** Read bounded pages so the CloudBase default page never silently truncates an MVP list. */
export async function listAll<T>(collection: string, query: Record<string, unknown>, orderField = '_id', direction: 'asc' | 'desc' = 'asc'): Promise<T[]> {
  const items: T[] = []
  const pageSize = 100
  for (let offset = 0; ; offset += pageSize) {
    let ref = db.collection(collection).where(query).orderBy(orderField, direction)
    if (orderField !== '_id') ref = ref.orderBy('_id', direction)
    const page = await ref.skip(offset).limit(pageSize).get()
    items.push(...page.data as T[])
    if (page.data.length < pageSize) return items
  }
}

export function withId<T extends { id?: string; _id?: string }>(item: T): T & { id: string } {
  const { _id, ...data } = item
  return { ...data, id: item.id || _id || '' } as T & { id: string }
}

export async function add<T extends Record<string, unknown>>(collection: string, data: T): Promise<string> {
  const result = await db.collection(collection).add({ data })
  return result.data._id
}

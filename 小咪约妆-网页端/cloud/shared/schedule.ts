import { createHash, randomUUID } from 'node:crypto'
import { ErrorCode } from '@makeup-tool/contracts'
import { AppError, type DocumentRef, type TransactionRef } from './runtime'

export function newId(prefix: string): string { return `${prefix}-${randomUUID()}` }
export async function optionalDocument<T>(ref: DocumentRef): Promise<T | undefined> {
  try { return (await ref.get()).data as T | undefined }
  catch (error) { if (error instanceof Error && /document.*(?:not exist|not found)|记录不存在/i.test(error.message)) return undefined; throw error }
}
export interface ScheduleEntry { id: string; startAt: string; endAt: string; kind: 'booking' | 'block' }
interface ScheduleDay { artistId: string; day: string; entries: ScheduleEntry[]; updatedAt: string }
function dayKey(value: string): string { return new Date(Date.parse(value) + 8 * 3600_000).toISOString().slice(0, 10) }
function intervalDays(startAt: string, endAt: string): string[] {
  const start = dayKey(startAt), end = dayKey(new Date(Date.parse(endAt) - 1).toISOString())
  return start === end ? [start] : [start, end]
}
function lockId(artistId: string, day: string): string { return createHash('sha256').update(`${artistId}|${day}`).digest('hex') }
export function overlaps(a: Pick<ScheduleEntry, 'startAt' | 'endAt'>, b: Pick<ScheduleEntry, 'startAt' | 'endAt'>): boolean { return Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(a.endAt) > Date.parse(b.startAt) }
/** Every reservation and unavailable block reads/writes the same artist-day document. */
export async function reserveSlot(transaction: TransactionRef, artistId: string, entry: ScheduleEntry): Promise<void> {
  for (const day of intervalDays(entry.startAt, entry.endAt)) {
    const ref = transaction.collection('scheduleDays').doc(lockId(artistId, day))
    const previous = await optionalDocument<ScheduleDay>(ref)
    const entries = (previous?.entries || []).filter((item) => item.id !== entry.id)
    if (entries.some((item) => overlaps(item, entry))) throw new AppError(ErrorCode.VALIDATION_ERROR, '这段时间已被预约或暂停接约，请选择其他时间')
    if (entries.length >= 200) throw new AppError(ErrorCode.VALIDATION_ERROR, '当日安排已满，请选择其他日期')
    await ref.set({ data: { artistId, day, entries: [...entries, entry], updatedAt: new Date().toISOString() } })
  }
}
export async function releaseSlot(transaction: TransactionRef, artistId: string, entry: Pick<ScheduleEntry, 'id' | 'startAt' | 'endAt'>): Promise<void> {
  for (const day of intervalDays(entry.startAt, entry.endAt)) {
    const ref = transaction.collection('scheduleDays').doc(lockId(artistId, day))
    const previous = await optionalDocument<ScheduleDay>(ref)
    if (previous) await ref.update({ data: { entries: previous.entries.filter((item) => item.id !== entry.id), updatedAt: new Date().toISOString() } })
  }
}

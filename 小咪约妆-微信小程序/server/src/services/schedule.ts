import mongoose, { Types, type ClientSession } from 'mongoose'
import { AppError } from '../lib/http.js'
import { ScheduleSlotModel } from '../models/Portal.js'

export const SLOT_MS = 15 * 60 * 1000
export function scheduleTimes(start: string, end: string, now = Date.now()): { startAt: Date; endAt: Date; slots: Date[] } {
  const from = Date.parse(start), to = Date.parse(end)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || (to - from) > 24 * 60 * 60 * 1000 || from <= now || from > now + 180 * 86400000 || from % SLOT_MS || to % SLOT_MS) throw new AppError(422, 'VALIDATION_ERROR', '请选择未来 180 天内、按 15 分钟对齐的有效时间段')
  const slots: Date[] = []
  for (let at = from; at < to; at += SLOT_MS) slots.push(new Date(at))
  return { startAt: new Date(from), endAt: new Date(to), slots }
}

export async function portalTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  try { return await mongoose.connection.transaction(work) }
  catch (error) {
    if (error instanceof AppError) throw error
    const code = error && typeof error === 'object' && 'code' in error ? Number(error.code) : undefined
    if (code === 11000) throw new AppError(409, 'DATA_CONFLICT', '记录已变化，请刷新后重试')
    if (code === 20 || code === 303 || (error instanceof Error && /replica set|Transaction numbers|transactions are not supported/i.test(error.message))) throw new AppError(503, 'TRANSACTIONS_REQUIRED', '预约服务需要支持事务的数据库，请联系维护者')
    throw error
  }
}

export async function occupySchedule(session: ClientSession, artistId: Types.ObjectId, ownerId: Types.ObjectId, ownerType: 'BOOKING' | 'BLOCK', slots: Date[]): Promise<void> {
  try { await ScheduleSlotModel.insertMany(slots.map((at) => ({ artistId, ownerId, ownerType, at })), { session, ordered: true }) }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 11000) throw new AppError(409, 'SCHEDULE_CONFLICT', '该时段已被预约或设为不可用，请重新选择')
    throw error
  }
}
export async function releaseSchedule(session: ClientSession, ownerId: Types.ObjectId): Promise<void> { await ScheduleSlotModel.deleteMany({ ownerId }, { session }) }

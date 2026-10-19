import { isValidObjectId } from 'mongoose'
import { AppError } from './http.js'
import { serialize } from './serialize.js'
export function objectId(value: string): string { if (!isValidObjectId(value)) throw new AppError(404, 'NOT_FOUND', '记录不存在'); return value }
export function portalView(value: unknown): Record<string, unknown> {
  const result = serialize(value)
  for (const key of ['artistId', 'consumerId', 'publisherUserId', 'userId', 'bookingId', 'campaignId', 'createdBy', 'sourceBookingId']) if (result[key] != null) result[key] = String(result[key])
  for (const key of ['startAt', 'endAt', 'readAt']) if (result[key] instanceof Date) result[key] = result[key].toISOString()
  if (Array.isArray(result.assignedArtistIds)) result.assignedArtistIds = result.assignedArtistIds.map(String)
  if (result.requestExpiresAt instanceof Date) result.expiresAt = result.requestExpiresAt.toISOString()
  delete result.dedupeKey; delete result.requestExpiresAt; delete result.reminderQueuedAt
  return result
}

import { ErrorCode, ReviewStatus, type ArtistProfile, type AvailabilityBlock, type Booking, type PublicAvailabilitySnapshot } from '@makeup-tool/contracts'
import { isEffectiveBookingBlock, isEnabledCampusArea, normalizePublicAvailabilityQuery, publicBusyIntervals } from '@makeup-tool/validation'
import { getById } from '../../repositories/collections'
import { requestDeadline } from '../../shared/bookingExpiry'
import { AppError, db, type CloudUser } from '../../shared/runtime'

async function readBoundedHistory<T>(collection: string, artistId: string): Promise<T[] | undefined>
{
  const pageSize = 100
  const maximumItems = 200
  const items: T[] = []
  for (let offset = 0; offset < maximumItems; offset += pageSize)
  {
    const page = await db.collection(collection).where({ artistId }).orderBy('startAt', 'desc').orderBy('_id', 'desc').skip(offset).limit(pageSize).get()
    items.push(...page.data as T[])
    if (page.data.length < pageSize) return items
  }
  const overflow = await db.collection(collection).where({ artistId }).orderBy('startAt', 'desc').orderBy('_id', 'desc').skip(maximumItems).limit(1).get()
  return overflow.data.length ? undefined : items
}

export async function getPublicAvailability(payload: Record<string, unknown>): Promise<PublicAvailabilitySnapshot>
{
  let query
  try
  {
    query = normalizePublicAvailabilityQuery(payload)
  }
  catch (error)
  {
    throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '档期查询参数不正确')
  }
  const artists = await Promise.all(query.artistIds.map(async artistId =>
  {
    const unchecked = { artistId, checked: false, busy: [] }
    let profile: ArtistProfile, owner: CloudUser
    try
    {
      profile = await getById<ArtistProfile>('artistProfiles', artistId)
      if (profile.disabled || profile.status !== ReviewStatus.APPROVED || !profile.areaIds.some(isEnabledCampusArea)) return unchecked
      owner = await getById<CloudUser>('users', profile.userId)
    }
    catch (error)
    {
      if (error instanceof AppError && error.code === ErrorCode.NOT_FOUND) return unchecked
      throw error
    }
    if (!['ACTIVE', 'NORMAL'].includes(owner.status)) return unchecked
    const [blocks, bookings] = await Promise.all([
      readBoundedHistory<AvailabilityBlock>('availabilityBlocks', artistId),
      readBoundedHistory<Booking>('bookings', artistId),
    ])
    if (!blocks || !bookings) return unchecked
    const busy = publicBusyIntervals([...blocks, ...bookings.filter(item => isEffectiveBookingBlock(item, Date.now(), requestDeadline(item)))], query.date)
    return { artistId, checked: true, busy }
  }))
  return { date: query.date, checkedAt: new Date().toISOString(), artists }
}

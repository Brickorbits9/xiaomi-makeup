import { ContentReviewStatus, VerificationStatus, type ArtistProfile, type ArtistService, type AvailabilitySlot, type Post } from '@aphro/contracts'
import { getById, list } from '../../repositories/collections'
import { createMain, stringField } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  if (action === 'getArtistProfile') {
    const artistId = stringField(payload, 'artistId')
    const artist = await getById<ArtistProfile>('artistProfiles', artistId)
    if (artist.verificationStatus !== VerificationStatus.APPROVED) return { artist: null, posts: [], services: [], slots: [] }
    const [posts, services, slots] = await Promise.all([
      list<Post>('posts', { artistId, reviewStatus: ContentReviewStatus.APPROVED }, 30),
      list<ArtistService>('services', { artistId, status: ContentReviewStatus.APPROVED }, 20),
      list<AvailabilitySlot>('availability', { artistId, status: 'AVAILABLE' }, 60),
    ])
    return { artist, posts, services, slots }
  }
  if (action === 'searchArtists') {
    const areaId = typeof payload.areaId === 'string' ? payload.areaId : 'area-xiaoguwei'
    return list<ArtistProfile>('artistProfiles', { verificationStatus: VerificationStatus.APPROVED, areaIds: areaId }, 30)
  }
  throw new Error(`Unknown artist action: ${action}`)
})


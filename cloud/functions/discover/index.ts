import { ContentReviewStatus, VerificationStatus, type ArtistProfile, type HotArea, type Post } from '@aphro/contracts'
import { list } from '../../repositories/collections'
import { createMain } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  if (action === 'getDiscoverFeed') {
    const areaId = typeof payload.areaId === 'string' ? payload.areaId : 'area-xiaoguwei'
    const [artists, posts, areas] = await Promise.all([
      list<ArtistProfile>('artistProfiles', { verificationStatus: VerificationStatus.APPROVED, featured: true }, 6),
      list<Post>('posts', { reviewStatus: ContentReviewStatus.APPROVED, areaId }, 20),
      list<HotArea>('hotAreas', { status: 'HOT' }, 20),
    ])
    return { artists, posts, areas }
  }
  if (action === 'listHotAreas') return list<HotArea>('hotAreas', { status: 'HOT' }, 20)
  if (action === 'listPosts') return list<Post>('posts', { reviewStatus: ContentReviewStatus.APPROVED }, Number(payload.limit) || 20)
  throw new Error(`Unknown discover action: ${action}`)
})


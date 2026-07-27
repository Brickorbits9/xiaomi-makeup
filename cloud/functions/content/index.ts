import { ContentReviewStatus, ErrorCode, UserRole, type ArtistService, type Post } from '@aphro/contracts'
import { detectTextRisk } from '@aphro/validation'
import { add, findOne, getById, list } from '../../repositories/collections'
import { requireApprovedArtist } from '../../shared/authorization'
import { AppError, createMain, currentUser, db, stringField } from '../../shared/runtime'

interface StoredInteraction { _id: string; userId: string; targetType: string; targetId: string; action: string }

export const main = createMain(async (action, payload) => {
  if (action === 'createPost') {
    const user = await currentUser()
    const artist = await requireApprovedArtist(user)
    const title = stringField(payload, 'title')
    const content = stringField(payload, 'content', false)
    const tags = Array.isArray(payload.tags) ? payload.tags.filter((item): item is string => typeof item === 'string').slice(0, 8) : []
    const media = Array.isArray(payload.media) ? payload.media.slice(0, 9) : []
    if (!tags.length || !media.length) throw new AppError(ErrorCode.VALIDATION_ERROR, '标签与作品图片不能为空')
    if (detectTextRisk(`${title} ${content}`).length) throw new AppError(ErrorCode.CONTENT_RISK, '作品文案可能含联系方式或外链')
    const timestamp = new Date().toISOString()
    const id = await add('posts', { artistId: artist.id, media, title, content, tags, areaId: stringField(payload, 'areaId'), linkedServiceId: typeof payload.linkedServiceId === 'string' ? payload.linkedServiceId : '', reviewStatus: ContentReviewStatus.DRAFT, metrics: { likes: 0, favorites: 0, comments: 0 }, createdAt: timestamp, updatedAt: timestamp })
    return { id, reviewStatus: ContentReviewStatus.DRAFT }
  }
  if (action === 'submitPost') {
    const user = await currentUser(); const artist = await requireApprovedArtist(user); const postId = stringField(payload, 'postId')
    const post = await getById<Post>('posts', postId)
    if (post.artistId !== artist.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '不能提交他人作品')
    await db.collection('posts').doc(postId).update({ data: { reviewStatus: ContentReviewStatus.PENDING, updatedAt: new Date().toISOString() } })
    return { postId, reviewStatus: ContentReviewStatus.PENDING }
  }
  if (action === 'createService') {
    const user = await currentUser(); const artist = await requireApprovedArtist(user)
    const data: Omit<ArtistService, 'id'> = {
      artistId: artist.id, name: stringField(payload, 'name'), summary: stringField(payload, 'summary'),
      priceFrom: Number(payload.priceFrom), priceUnit: stringField(payload, 'priceUnit'), durationMin: Number(payload.durationMin), bufferMin: Number(payload.bufferMin),
      scenes: Array.isArray(payload.scenes) ? payload.scenes.filter((item): item is string => typeof item === 'string') : [],
      inclusions: Array.isArray(payload.inclusions) ? payload.inclusions.filter((item): item is string => typeof item === 'string') : [], addons: [], preparation: [],
      cancellationPolicy: stringField(payload, 'cancellationPolicy'), status: ContentReviewStatus.PENDING,
    }
    if (!Number.isFinite(data.priceFrom) || data.priceFrom < 0 || data.durationMin < 30) throw new AppError(ErrorCode.VALIDATION_ERROR, '价格或时长不正确')
    const id = await add('services', { ...data })
    return { id, status: ContentReviewStatus.PENDING }
  }
  if (action === 'toggleInteraction') {
    const user = await currentUser(); const targetType = stringField(payload, 'targetType'); const targetId = stringField(payload, 'targetId'); const interactionAction = stringField(payload, 'interactionAction')
    if (targetType !== 'post') throw new AppError(ErrorCode.VALIDATION_ERROR, '当前仅支持作品互动')
    if (!['LIKE', 'FAVORITE'].includes(interactionAction)) throw new AppError(ErrorCode.VALIDATION_ERROR, '互动类型不正确')
    const existing = await findOne<StoredInteraction>('interactions', { userId: user.id, targetType, targetId, action: interactionAction })
    const metric = interactionAction === 'LIKE' ? 'metrics.likes' : 'metrics.favorites'
    if (existing) { await db.collection('interactions').doc(existing._id).remove(); await db.collection(`${targetType}s`).doc(targetId).update({ data: { [metric]: db.command.inc(-1) } }); return { active: false } }
    await add('interactions', { userId: user.id, targetType, targetId, action: interactionAction, createdAt: new Date().toISOString() })
    await db.collection(`${targetType}s`).doc(targetId).update({ data: { [metric]: db.command.inc(1) } })
    return { active: true }
  }
  if (action === 'listArtistServices') return list<ArtistService>('services', { artistId: stringField(payload, 'artistId'), status: ContentReviewStatus.APPROVED }, 30)
  throw new Error(`Unknown content action: ${action}`)
})

import { ErrorCode, ReviewStatus, type ArtistProfile, type Work } from '@makeup-tool/contracts'
import { AppError, createMain, currentUser, db, requireVerifiedIdentity, stringField, type CloudUser } from '../../shared/runtime'
import { getById } from '../../repositories/collections'
import { getPublicCatalog } from '../public/index'
import { optionalDocument } from '../../shared/schedule'

interface FavoriteList { userId: string; workIds: string[]; updatedAt: string }
const maxFavorites = 500
function ids(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > maxFavorites || value.some((id) => typeof id !== 'string' || !id || id.length > 150)) throw new AppError(ErrorCode.VALIDATION_ERROR, '收藏最多 500 项，请检查作品编号')
  return [...new Set(value)]
}
export const main = createMain(async (action, payload) => {
  const user = await currentUser()
  requireVerifiedIdentity(user)
  if (action === 'list') return (await optionalDocument<FavoriteList>(db.collection('favoriteLists').doc(user.id)))?.workIds || []
  let adding: string[] = []
  let removing = ''
  if (action === 'set') {
    const id = stringField(payload, 'id')
    if (id.length > 150 || typeof payload.selected !== 'boolean') throw new AppError(ErrorCode.VALIDATION_ERROR, '收藏操作不正确')
    if (payload.selected) {
      const work = await getById<Work>('works', id)
      const artist = await getById<ArtistProfile>('artistProfiles', work.artistId)
      const owner = await getById<CloudUser>('users', artist.userId)
      if (work.status !== ReviewStatus.APPROVED || !work.rightsConfirmed || artist.status !== ReviewStatus.APPROVED || artist.disabled || !['ACTIVE', 'NORMAL'].includes(owner.status)) throw new AppError(ErrorCode.NOT_FOUND, '作品当前不可收藏')
      adding = [id]
    } else removing = id
  } else if (action === 'import') {
    const requested = ids(payload.ids)
    const catalog = await getPublicCatalog()
    const visible = new Set(catalog.works.map((work) => work.id))
    adding = requested.filter((id) => visible.has(id))
  } else throw new AppError(ErrorCode.VALIDATION_ERROR, '收藏操作不正确')
  return db.runTransaction(async (transaction) => {
    const ref = transaction.collection('favoriteLists').doc(user.id)
    const existing = (await optionalDocument<FavoriteList>(ref))?.workIds || []
    const result = [...new Set([...existing.filter((id) => id !== removing), ...adding])]
    if (result.length > maxFavorites) throw new AppError(ErrorCode.VALIDATION_ERROR, '收藏已达 500 项，请先整理收藏')
    await ref.set({ data: { userId: user.id, workIds: result, updatedAt: new Date().toISOString() } })
    return result
  })
})

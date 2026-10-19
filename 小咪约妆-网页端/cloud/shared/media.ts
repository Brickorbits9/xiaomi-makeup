import { createHash, randomUUID } from 'node:crypto'
import { ErrorCode, ReviewStatus, UserRole, type ArtistProfile, type Work } from '@makeup-tool/contracts'
import { AppError, currentIdentity, currentUser, db, requireVerifiedIdentity, type CloudUser } from './runtime'
import { cloudbaseServer } from './webIdentity'
import { optionalDocument } from './schedule'

const maximumBytes = 2 * 1024 * 1024
function sameEnvironment(fileID: string): boolean {
  const env = process.env.CLOUDBASE_ENV_ID || process.env.TCB_ENV || process.env.SCF_NAMESPACE
  if (!env) throw new AppError(ErrorCode.NETWORK_ERROR, '图片服务环境尚未配置')
  return fileID.startsWith(`cloud://${env}.`) || fileID.startsWith(`cloud://${env}/`)
}
export function decodeImage(payload: Record<string, unknown>): { content: Buffer; extension: string } {
  const value = payload.base64
  if (typeof value !== 'string' || !value || value.length > Math.ceil(maximumBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new AppError(ErrorCode.VALIDATION_ERROR, '请选择不超过 2MB 的 JPG、PNG 或 WebP 图片')
  const content = Buffer.from(value, 'base64')
  if (content.length > maximumBytes || content.length < 12) throw new AppError(ErrorCode.VALIDATION_ERROR, '图片大小不正确')
  const extension = content.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'png'
    : content[0] === 255 && content[1] === 216 && content[2] === 255 ? 'jpg'
      : content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : ''
  if (!extension) throw new AppError(ErrorCode.VALIDATION_ERROR, '图片格式不受支持，请选择 JPG、PNG 或 WebP')
  return { content, extension }
}

/** Storage denies all direct browser access. Only registered users can ask the
 * backend to upload validated image bytes; no storage credentials reach H5. */
export async function uploadImage(payload: Record<string, unknown>): Promise<{ fileID: string }> {
  const user = await currentUser(); requireVerifiedIdentity(user)
  const image = decodeImage(payload)
  const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
  const rateId = createHash('sha256').update(`${day}:${user.id}`).digest('hex')
  await db.runTransaction(async (transaction) => {
    const ref = transaction.collection('mediaUsage').doc(rateId)
    const previous = await optionalDocument<{ count: number }>(ref)
    const count = previous?.count || 0
    if (count >= 50) throw new AppError(ErrorCode.PERMISSION_DENIED, '今日图片上传次数已达上限，请明天再试')
    await ref.set({ data: { day, count: count + 1 } })
  })
  const path = `uploads/${Date.now()}-${randomUUID()}.${image.extension}`
  const result = await cloudbaseServer.uploadFile({ cloudPath: path, fileContent: image.content })
  if (!result.fileID) throw new AppError(ErrorCode.NETWORK_ERROR, '图片上传未完成，请重试')
  const id = createHash('sha256').update(result.fileID).digest('hex')
  await db.collection('mediaAssets').doc(id).set({ data: { fileID: result.fileID, ownerId: user.id, size: image.content.length, createdAt: new Date().toISOString() } })
  return { fileID: result.fileID }
}

/** New private storage references must originate from this user's upload.
 * An unchanged historical reference remains usable during the H5 migration. */
export async function assertOwnedImage(user: CloudUser, fileID: string, previous: string[] = []): Promise<void> {
  if (!fileID.startsWith('cloud://')) return
  if (!sameEnvironment(fileID)) throw new AppError(ErrorCode.PERMISSION_DENIED, '请先迁移旧云环境图片或重新上传')
  const manifest = await optionalDocument<{ ownerId: string }>(db.collection('mediaAssets').doc(createHash('sha256').update(fileID).digest('hex')))
  if (manifest ? manifest.ownerId === user.id : previous.includes(fileID)) return
  throw new AppError(ErrorCode.PERMISSION_DENIED, '请上传自己的图片后再保存')
}

async function activePublicProfile(id: string): Promise<ArtistProfile | undefined> {
  const profile = await optionalDocument<ArtistProfile>(db.collection('artistProfiles').doc(id))
  if (!profile || profile.disabled || profile.status !== ReviewStatus.APPROVED) return undefined
  const owners = (await db.collection('users').where({ id: profile.userId }).limit(1).get()).data as CloudUser[]
  return owners[0] && ['ACTIVE', 'NORMAL'].includes(owners[0].status) ? profile : undefined
}
async function readable(fileID: string, user?: CloudUser): Promise<boolean> {
  if (user?.role === UserRole.ADMIN) return true
  const manifest = await optionalDocument<{ ownerId: string }>(db.collection('mediaAssets').doc(createHash('sha256').update(fileID).digest('hex')))
  if (user) {
    if (manifest?.ownerId === user.id) return true
    if (!manifest && user.personalProfile?.avatar === fileID) return true
    const ownProfiles = (await db.collection('artistProfiles').where({ userId: user.id, avatar: fileID }).limit(1).get()).data
    const works = (await db.collection('works').where({ image: fileID }).limit(100).get()).data as Work[]
    const ownWorks: Work[] = []
    for (const work of works) {
      const profile = await optionalDocument<ArtistProfile>(db.collection('artistProfiles').doc(work.artistId))
      if (profile?.userId === user.id) ownWorks.push(work)
    }
    if (!manifest && (ownProfiles.length || ownWorks.length)) return true
  }
  const profiles = (await db.collection('artistProfiles').where({ avatar: fileID, status: ReviewStatus.APPROVED }).limit(100).get()).data as ArtistProfile[]
  for (const profile of profiles) if (await activePublicProfile(profile.id || (profile as ArtistProfile & { _id?: string })._id || '')) return true
  const works = (await db.collection('works').where({ image: fileID, status: ReviewStatus.APPROVED, rightsConfirmed: true }).limit(100).get()).data as Work[]
  for (const work of works) if (await activePublicProfile(work.artistId)) return true
  return false
}

export async function resolveImages(payload: Record<string, unknown>): Promise<Record<string, string>> {
  if (!Array.isArray(payload.fileIDs) || payload.fileIDs.length > 30 || payload.fileIDs.some((value) => typeof value !== 'string' || value.length > 1000 || !/^cloud:\/\/[A-Za-z0-9._-]+\/[A-Za-z0-9/_ .-]+\.(jpg|jpeg|png|webp)$/i.test(value))) throw new AppError(ErrorCode.VALIDATION_ERROR, '图片引用格式不正确')
  let user: CloudUser | undefined
  const identity = await currentIdentity()
  if (!identity.anonymous) {
    try { user = await currentUser() }
    catch (error) { if (!(error instanceof AppError && error.code === ErrorCode.AUTH_REQUIRED)) throw error }
  }
  const allowed: string[] = []
  for (const fileID of new Set(payload.fileIDs as string[])) if (sameEnvironment(fileID) && !fileID.split('/').includes('..') && await readable(fileID, user)) allowed.push(fileID)
  if (!allowed.length) return {}
  const result = await cloudbaseServer.getTempFileURL({ fileList: allowed.map((fileID) => ({ fileID, maxAge: 300 })) })
  return Object.fromEntries(result.fileList.filter((item) => item.tempFileURL && /^https:\/\//.test(item.tempFileURL)).map((item) => [item.fileID, item.tempFileURL]))
}

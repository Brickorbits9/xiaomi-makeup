import { ErrorCode, OrderStatus, VerificationStatus, type ArtistProfile, type Order, type User } from '@aphro/contracts'
import { AppError } from './runtime'
import { findOne } from '../repositories/collections'

export async function requireApprovedArtist(user: User): Promise<ArtistProfile> {
  const artist = await findOne<ArtistProfile>('artistProfiles', { userId: user.id, verificationStatus: VerificationStatus.APPROVED })
  if (!artist) throw new AppError(ErrorCode.ARTIST_NOT_VERIFIED, '只有认证妆造师可以执行此操作')
  return artist
}

export function requireOrderParticipant(order: Order, user: User, artist?: ArtistProfile) {
  if (order.consumerId !== user.id && artist?.userId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '你不是该订单参与者')
}

export function requireWritableOrder(order: Order) {
  if ([OrderStatus.CANCELLED, OrderStatus.CLOSED].includes(order.status)) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '订单已关闭，会话仅供查看')
}


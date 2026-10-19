import { ErrorCode, ReviewStatus, type ArtistProfile } from '@makeup-tool/contracts'
import { findOne } from '../repositories/collections'
import { AppError, type CloudUser } from './runtime'
export async function requirePublisherProfile(user: CloudUser): Promise<ArtistProfile> { const profile = await findOne<ArtistProfile>('artistProfiles', { userId: user.id }); if (!profile) throw new AppError(ErrorCode.PUBLISHER_REQUIRED, '请先填写发布者资料'); requireEnabledProfile(profile); return profile }
export function requireEnabledProfile(profile: ArtistProfile) { if (profile.disabled || profile.status === ReviewStatus.DISABLED) throw new AppError(ErrorCode.PERMISSION_DENIED, '发布者已被停用') }
export function requireApprovedProfile(profile: ArtistProfile) { if (profile.status !== ReviewStatus.APPROVED || profile.disabled) throw new AppError(ErrorCode.PUBLISHER_REQUIRED, '资料审核通过后才能公开发布作品') }

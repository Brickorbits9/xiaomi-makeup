import type { ArtistProfile, Gender } from '@makeup-tool/contracts'
import { isGender, isServiceGenderScope } from '@makeup-tool/validation'

export function genderLabel(gender?: Gender): string {
  return gender === 'male' ? '男' : gender === 'female' ? '女' : '未填写'
}

export function serviceGenderScopeLabel(artist?: Pick<ArtistProfile, 'gender' | 'serviceGenderScope'>): string {
  if (!isGender(artist?.gender) || !isServiceGenderScope(artist?.serviceGenderScope)) return '接约范围待补齐'
  return artist.serviceGenderScope === 'same_gender' ? `仅接${genderLabel(artist.gender)}性消费者` : '愿意服务所有消费者'
}

export function genderMatchExplanation(consumerGender: Gender | undefined, artist?: Pick<ArtistProfile, 'gender' | 'serviceGenderScope'>): string {
  if (!isGender(consumerGender)) return '填写本人性别后，可优先匹配同性化妆师。'
  if (!isGender(artist?.gender) || !isServiceGenderScope(artist?.serviceGenderScope)) return '化妆师需补齐性别与接约范围后，才能接受新预约。'
  if (consumerGender === artist.gender) return '根据你填写的性别，优先推荐同性化妆师。'
  return artist.serviceGenderScope === 'all' ? '这位化妆师已明确选择愿意服务所有消费者。' : '这位化妆师当前仅接同性消费者，请选择其他方案。'
}

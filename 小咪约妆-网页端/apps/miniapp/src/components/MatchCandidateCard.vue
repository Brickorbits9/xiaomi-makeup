<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { registeredUiAction } from '@/utils/registeredUi'

import { ref } from 'vue'
import { serviceGenderScopeLabel } from '@/utils/genderPresentation'
import type { ArtistProfile, MatchCandidate, ServiceItem, Work } from '@makeup-tool/contracts'
import MakeupToolButton from '@/components/MakeupToolButton.vue'

defineProps<{ candidate: MatchCandidate; artist: ArtistProfile; service?: ServiceItem; work?: Work; areaName: string; suitability?: 'suitable' | 'not_suitable'; contactIntent?: boolean }>()
defineEmits<{ suitable: []; unsuitable: []; contact: []; artist: []; work: [] }>()
const imageFailed = ref(false)
</script>

<template>
  <view class="candidate surface">
    <button class="candidate__identity" @tap="registeredUiAction(() => { $emit('artist') })"><view><text>{{ artist.displayName }}</text><text>{{ service?.name || '服务项目待确认' }} · {{ areaName }}</text></view><text v-if="artist.isDemo" class="demo-badge">演示资料</text><text class="candidate__arrow">›</text></button>
    <button v-if="work" class="candidate__work" @tap="registeredUiAction(() => { $emit('work') })"><CloudImage v-if="!imageFailed" :src="work.image" mode="aspectFill" @error="imageFailed = true"/><view v-else class="candidate__image-error">作品图片暂未加载</view><view><text>{{ work.title }}</text><text>{{ work.style }} · {{ work.scene }}{{ work.isDemo ? ' · 演示作品' : '' }}</text></view></button>
    <text v-else class="candidate__no-work">暂无公开作品，请进一步确认服务效果。</text>
    <view class="candidate__price"><text>{{ candidate.referencePrice > 0 ? `参考 ¥${candidate.referencePrice}/${candidate.priceUnit || '次'}` : '费用待确认' }}</text><text>时长：{{ service?.durationMinutes ? `${service.durationMinutes} 分钟` : '待确认' }}</text></view>
    <text class="candidate__inclusions">费用包含：{{ service?.inclusions?.length ? service.inclusions.join(' / ') : '待确认' }}</text>
    <text class="candidate__scope">接约范围：{{ serviceGenderScopeLabel(artist) }}</text>
    <view v-if="candidate.reasons.length" class="candidate__reasons"><text>为什么适合</text><text v-for="reason in candidate.reasons" :key="reason">· {{ reason }}</text></view>
    <view class="candidate__confirmations"><text>联系前需确认</text><text v-for="confirmation in candidate.confirmations" :key="confirmation">· {{ confirmation }}</text><text v-if="!candidate.confirmations.length">· 具体费用、服务地点和可用档期</text></view>
    <view class="candidate__feedback"><button :class="{ selected: suitability === 'suitable' }" @tap="registeredUiAction(() => { $emit('suitable') })">{{ suitability === 'suitable' ? '✓ 觉得合适' : '觉得合适' }}</button><button :class="{ selected: suitability === 'not_suitable' }" @tap="registeredUiAction(() => { $emit('unsuitable') })">{{ suitability === 'not_suitable' ? '✓ 暂不合适' : '暂不合适' }}</button></view>
    <MakeupToolButton @tap="registeredUiAction(() => { $emit('contact') })">查看资料并联系</MakeupToolButton>
    <text v-if="suitability" class="candidate__feedback-note">反馈已在本设备保存，可重新选择。</text>
    <text class="candidate__feedback-note">{{ contactIntent ? '已记录联系意向；这不代表咨询成功或预约成交。' : '反馈仅保存在本设备，用于调整同类需求的候选顺序。' }}</text>
  </view>
</template>

<style scoped lang="scss">
.candidate { padding: 24rpx; }
.candidate__identity { width: 100%; min-height: 80rpx; margin: 0 0 18rpx; padding: 0; display: flex; align-items: center; gap: 12rpx; background: transparent; color: var(--makeup-text); text-align: left; }
.candidate__identity > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.candidate__identity > view text:first-child { font-size: 15px; font-weight: 750; }
.candidate__identity > view text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.candidate__arrow { color: var(--makeup-sage-deep); font-size: 22px; }
.candidate__work { width: 100%; margin: 0 0 20rpx; padding: 0; overflow: hidden; border-radius: 20rpx; display: flex; align-items: stretch; background: var(--makeup-sky-soft); color: var(--makeup-text); text-align: left; }
.candidate__work > image, .candidate__image-error { width: 180rpx; height: 200rpx; flex: none; }
.candidate__image-error { padding: 16rpx; display: flex; align-items: center; color: var(--makeup-secondary); font-size: 13px; }
.candidate__work > view:last-child { min-width: 0; padding: 20rpx; display: flex; flex-direction: column; justify-content: center; gap: 8rpx; }
.candidate__work > view:last-child text:first-child { font-size: 14px; font-weight: 650; }
.candidate__work > view:last-child text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.candidate__no-work { display: block; margin-bottom: 18rpx; color: var(--makeup-secondary); font-size: 13px; }
.candidate__price { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6rpx 16rpx; }
.candidate__price text:first-child { font-size: 15px; font-weight: 750; }
.candidate__price text:last-child, .candidate__scope { display: block; margin-top: 12rpx; color: var(--makeup-primary); font-size: 13px; }
.candidate__inclusions { color: var(--makeup-secondary); font-size: 13px; }
.candidate__inclusions { display: block; margin-top: 8rpx; }
.candidate__reasons, .candidate__confirmations { margin-top: 18rpx; display: flex; flex-direction: column; gap: 6rpx; font-size: 13px; }
.candidate__reasons > text:first-child, .candidate__confirmations > text:first-child { font-weight: 700; }
.candidate__reasons > text:not(:first-child) { color: var(--makeup-sage-deep); }
.candidate__confirmations { padding: 18rpx; border-radius: 16rpx; background: var(--makeup-sky-soft); }
.candidate__feedback { margin: 20rpx 0 14rpx; display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; }
.candidate__feedback button { min-height: 80rpx; margin: 0; padding: 14rpx; border: 2rpx solid var(--makeup-border); border-radius: 18rpx; background: var(--makeup-card); color: var(--makeup-secondary); font-size: 14px; }
.candidate__feedback .selected { border-color: var(--makeup-sage-deep); background: var(--makeup-soft); color: var(--makeup-sage-deep); font-weight: 650; }
.candidate__feedback-note { display: block; margin-top: 12rpx; color: var(--makeup-secondary); font-size: 13px; }
</style>

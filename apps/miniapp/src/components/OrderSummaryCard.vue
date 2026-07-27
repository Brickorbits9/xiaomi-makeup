<script setup lang="ts">
import { computed } from 'vue'
import type { ArtistProfile, ArtistService, AvailabilitySlot, Order } from '@aphro/contracts'
import { orderStatusLabel, shortDate } from '@/utils/format'
import StatusBadge from './StatusBadge.vue'
const props = defineProps<{ order: Order; artist?: ArtistProfile; service?: ArtistService; slot?: AvailabilitySlot; compact?: boolean }>()
defineEmits<{ open: [] }>()
const badgeTone = computed<'gold' | 'success' | 'risk'>(() => {
  if (props.order.status === 'CANCELLED') return 'risk'
  if (['CONFIRMED', 'IN_SERVICE', 'CLOSED'].includes(props.order.status)) return 'success'
  return 'gold'
})
</script>
<template>
  <view class="summary" :class="{ 'summary--compact': compact }" @tap="$emit('open')">
    <view class="summary__top"><text class="summary__eyebrow">ORDER · {{ order.id.slice(-6).toUpperCase() }}</text><StatusBadge :label="orderStatusLabel[order.status]" :tone="badgeTone" /></view>
    <text class="summary__service">{{ service?.name || '妆造服务' }}</text><text class="summary__artist">{{ artist?.displayName || '认证妆造师' }}</text>
    <view class="summary__facts"><text>{{ slot ? shortDate(slot.date) : '时间待查看' }}</text><text>{{ slot ? `${slot.startAt}–${slot.endAt}` : '' }}</text><text>{{ artist?.areaName || '广州大学城 · 小谷围岛' }}</text></view>
  </view>
</template>
<style scoped lang="scss">
.summary { padding: 28rpx; border: 1rpx solid var(--aphro-line); border-radius: 18rpx; background: var(--aphro-paper); }
.summary--compact { padding: 22rpx 24rpx; border-radius: 14rpx; }
.summary__top { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.summary__eyebrow { color: var(--aphro-gold); font-size: 19rpx; letter-spacing: 2rpx; }
.summary__service { display: block; margin-top: 22rpx; font-family: "Songti SC", STSong, serif; font-size: 32rpx; }
.summary__artist { display: block; margin-top: 5rpx; color: var(--aphro-muted); font-size: 23rpx; }
.summary__facts { margin-top: 20rpx; padding-top: 18rpx; display: flex; flex-wrap: wrap; gap: 8rpx 20rpx; border-top: 1rpx solid var(--aphro-line); color: var(--aphro-muted); font-size: 22rpx; }
</style>

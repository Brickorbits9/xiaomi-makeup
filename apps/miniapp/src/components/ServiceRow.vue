<script setup lang="ts">
import type { ArtistService } from '@aphro/contracts'
import { currency } from '@/utils/format'
defineProps<{ service: ArtistService }>()
defineEmits<{ open: [] }>()
</script>
<template>
  <view class="service" @tap="$emit('open')">
    <view class="service__content"><text class="service__name">{{ service.name }}</text><text class="service__summary">{{ service.summary }}</text><text class="service__meta">约 {{ service.durationMin }} 分钟 · {{ service.scenes.slice(0, 2).join(' / ') }}</text></view>
    <view class="service__price"><text>{{ currency(service.priceFrom) }}</text><text class="service__from">起</text><text class="service__arrow">›</text></view>
  </view>
</template>
<style scoped lang="scss">
.service { min-height: 156rpx; padding: 24rpx 0; display: flex; align-items: center; gap: 20rpx; border-bottom: 1rpx solid var(--aphro-line); }
.service__content { flex: 1; min-width: 0; }
.service__name { display: block; font-family: "Songti SC", STSong, serif; font-size: 30rpx; }
.service__summary { display: block; margin-top: 7rpx; color: var(--aphro-muted); font-size: 23rpx; }
.service__meta { display: block; margin-top: 10rpx; color: var(--aphro-muted); font-size: 21rpx; }
.service__price { display: flex; align-items: baseline; color: var(--aphro-graphite); font-size: 29rpx; font-weight: 600; white-space: nowrap; }
.service__from { margin-left: 3rpx; color: var(--aphro-muted); font-size: 19rpx; font-weight: 400; }
.service__arrow { margin-left: 12rpx; color: var(--aphro-gold); font-family: serif; font-size: 44rpx; font-weight: 300; }
</style>


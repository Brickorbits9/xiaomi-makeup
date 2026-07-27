<script setup lang="ts">
import type { ArtistProfile } from '@aphro/contracts'

withDefaults(
  defineProps<{ src?: string; alt: string; tone?: ArtistProfile['coverTone']; height?: string; label?: string }>(),
  { src: '', tone: 'stone', height: '520rpx', label: 'APHRO EDITORIAL' },
)
</script>

<template>
  <view class="visual" :class="`visual--${tone}`" :style="{ height }">
    <image v-if="src" class="visual__image" :src="src" :alt="alt" mode="aspectFill" lazy-load />
    <template v-else>
      <view class="visual__orb visual__orb--one" /><view class="visual__orb visual__orb--two" />
      <view class="visual__portrait"><view class="visual__head" /><view class="visual__shoulders" /></view>
      <text class="visual__label">{{ label }}</text><text class="visual__demo">演示素材</text>
    </template>
  </view>
</template>

<style scoped lang="scss">
.visual { position: relative; width: 100%; overflow: hidden; background: var(--aphro-stone); }
.visual__image { width: 100%; height: 100%; }
.visual--pearl { background: linear-gradient(145deg, #d9d2c8 0%, #f0ece4 42%, #aeb2ae 100%); }
.visual--stone { background: linear-gradient(145deg, #b7aa9b 0%, #ddd4c8 58%, #8e8277 100%); }
.visual--gold { background: linear-gradient(150deg, #8f7354 0%, #d9c49c 55%, #5d5146 100%); }
.visual--rose { background: linear-gradient(145deg, #a87974 0%, #d7b4aa 48%, #665452 100%); }
.visual--sage { background: linear-gradient(145deg, #849083 0%, #c6cabf 52%, #56605a 100%); }
.visual--ink { background: linear-gradient(145deg, #2f3338 0%, #74757b 52%, #1f2023 100%); }
.visual__orb { position: absolute; border-radius: 50%; filter: blur(2rpx); opacity: 0.5; }
.visual__orb--one { width: 320rpx; height: 320rpx; left: -100rpx; top: -60rpx; background: rgba(255, 255, 255, 0.38); }
.visual__orb--two { width: 260rpx; height: 260rpx; right: -100rpx; bottom: -40rpx; border: 2rpx solid rgba(255, 255, 255, 0.38); }
.visual__portrait { position: absolute; left: 50%; bottom: -40rpx; width: 68%; height: 82%; transform: translateX(-50%); }
.visual__head { position: absolute; left: 50%; top: 10%; width: 35%; height: 34%; transform: translateX(-50%); border-radius: 48% 48% 44% 44%; background: rgba(244, 240, 232, 0.76); box-shadow: inset -22rpx -12rpx 42rpx rgba(37, 36, 33, 0.12); }
.visual__shoulders { position: absolute; left: 50%; bottom: 0; width: 100%; height: 55%; transform: translateX(-50%); border-radius: 50% 50% 12% 12%; background: rgba(244, 240, 232, 0.65); box-shadow: inset -34rpx -18rpx 54rpx rgba(37, 36, 33, 0.14); }
.visual__label { position: absolute; left: 22rpx; bottom: 24rpx; color: rgba(251, 249, 245, 0.9); font-family: serif; font-size: 18rpx; letter-spacing: 3rpx; }
.visual__demo { position: absolute; right: 18rpx; top: 18rpx; padding: 6rpx 10rpx; border: 1rpx solid rgba(251, 249, 245, 0.4); color: rgba(251, 249, 245, 0.78); font-size: 18rpx; }
</style>

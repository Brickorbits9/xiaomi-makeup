<script setup lang="ts">
withDefaults(
  defineProps<{ title?: string; eyebrow?: string; back?: boolean; location?: string }>(),
  { title: '', eyebrow: '', back: false, location: '' },
)

defineEmits<{ location: [] }>()

function goBack() {
  const pages = getCurrentPages()
  if (pages.length > 1) uni.navigateBack()
  else uni.switchTab({ url: '/pages/discover/index' })
}
</script>

<template>
  <view class="header">
    <view class="header__safe" />
    <view class="header__bar">
      <button v-if="back" class="header__back" aria-label="返回" @tap="goBack">‹</button>
      <view v-else class="header__brand">APHRO</view>
      <view class="header__center">
        <text v-if="eyebrow" class="header__eyebrow">{{ eyebrow }}</text>
        <text v-if="title" class="header__title">{{ title }}</text>
      </view>
      <button v-if="location" class="header__location" @tap="$emit('location')">
        <text>{{ location }}</text><text class="header__chevron">⌄</text>
      </button>
      <view v-else class="header__spacer" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.header { position: relative; z-index: 20; margin: 0 -40rpx; background: rgba(244, 240, 232, 0.96); }
.header__safe { height: var(--status-bar-height); }
.header__bar { min-height: 104rpx; padding: 0 40rpx; display: flex; align-items: center; gap: 16rpx; }
.header__brand { width: 190rpx; font-family: Didot, "Times New Roman", serif; font-size: 31rpx; letter-spacing: 8rpx; }
.header__back { width: 88rpx; height: 88rpx; margin: 0; padding: 0 20rpx 8rpx 0; display: flex; align-items: center; justify-content: flex-start; background: transparent; color: var(--aphro-graphite); font-family: serif; font-size: 64rpx; font-weight: 300; line-height: 1; }
.header__center { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; }
.header__eyebrow { color: var(--aphro-gold); font-size: 18rpx; letter-spacing: 3rpx; }
.header__title { max-width: 320rpx; overflow: hidden; font-family: "Songti SC", STSong, serif; font-size: 31rpx; text-overflow: ellipsis; white-space: nowrap; }
.header__location { width: 230rpx; min-height: 88rpx; margin: 0; padding: 0; display: flex; align-items: center; justify-content: flex-end; gap: 8rpx; background: transparent; color: var(--aphro-muted); font-size: 23rpx; line-height: 1.3; }
.header__chevron { color: var(--aphro-gold); }
.header__spacer { width: 88rpx; }
</style>


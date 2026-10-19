<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
withDefaults(defineProps<{ kicker: string; title: string; description?: string; icon?: string; compact?: boolean }>(), { description: '', icon: '', compact: false })
</script>

<template>
  <view class="page-intro" :class="{ 'page-intro--compact': compact }">
    <view class="page-intro__copy">
      <text class="page-intro__kicker">{{ kicker }}</text>
      <text class="page-intro__title" role="heading" aria-level="1">{{ title }}</text>
      <text v-if="description" class="page-intro__description">{{ description }}</text>
    </view>
    <view v-if="icon" class="page-intro__visual" aria-hidden="true"><XiamiIcon :name="icon" :size="30" /></view>
    <slot />
  </view>
</template>

<style scoped lang="scss">
.page-intro { display: flex; align-items: center; gap: 20rpx; padding: 36rpx 0 32rpx; }
.page-intro__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12rpx; }
.page-intro__kicker { color: var(--makeup-primary); font-size: 12px; line-height: 1.5; letter-spacing: 1.2px; }
.page-intro__title { color: var(--makeup-text); font-size: 22px; font-weight: 700; line-height: 1.45; overflow-wrap: anywhere; }
.page-intro__description { color: var(--makeup-secondary); font-size: 15px; line-height: 1.6; }
.page-intro__visual { width: 100rpx; height: 100rpx; flex: none; border-radius: 24rpx; display: flex; align-items: center; justify-content: center; background: var(--makeup-soft); }
.page-intro--compact { padding: 0; }
@media (max-width: 340px) { .page-intro { gap: 16rpx; } .page-intro__visual { width: 88rpx; height: 88rpx; } }
</style>

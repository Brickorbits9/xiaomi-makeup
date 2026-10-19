<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
withDefaults(defineProps<{ title: string; icon: string; description?: string }>(), { description: '' })
defineEmits<{ tap: [] }>()
</script>

<template>
  <button class="feature-link" @tap="$emit('tap')">
    <view class="feature-link__icon"><XiamiIcon :name="icon" :size="26" /></view>
    <view class="feature-link__copy"><text class="feature-link__title">{{ title }}</text><text v-if="description" class="feature-link__description">{{ description }}</text></view>
    <XiamiIcon name="chevron-right" tone="muted" :size="18" />
  </button>
</template>

<style scoped lang="scss">
.feature-link { width: 100%; min-height: 76px !important; margin: 0; padding: 22rpx 0; display: flex; align-items: center; gap: 24rpx; border: 0; border-bottom: 1px solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-text); text-align: left; line-height: 1.5; }
.feature-link__icon { flex: none; width: 68rpx; display: flex; justify-content: flex-start; align-items: center; }
.feature-link__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.feature-link__title { font-size: 16px; font-weight: 600; }
.feature-link__description { color: var(--makeup-secondary); font-size: 14px; }
.feature-link:active { opacity: .7; }
</style>

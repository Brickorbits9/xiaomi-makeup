<script setup lang="ts">
import { ref } from 'vue'
import XiamiIcon from './XiamiIcon.vue'
defineProps<{ title: string }>()
const expanded = ref(false)
</script>

<template>
  <view class="info-note">
    <button class="info-note__toggle" :aria-expanded="expanded" @tap="expanded = !expanded"><XiamiIcon name="help" tone="muted" :size="18" /><text>{{ title }}</text><XiamiIcon :name="expanded ? 'chevron-down' : 'chevron-right'" tone="muted" :size="16" /></button>
    <view v-if="expanded" class="info-note__body"><slot /></view>
  </view>
</template>

<style scoped lang="scss">
.info-note { margin: 16rpx 0; }
.info-note__toggle { width: 100%; min-height: 44px; margin: 0; padding: 12rpx 0; display: flex; align-items: center; gap: 16rpx; border-radius: 0; background: transparent; color: var(--makeup-secondary); text-align: left; font-size: 14px; line-height: 1.5; }
.info-note__toggle > text { flex: 1; min-width: 0; }
.info-note__body { padding: 12rpx 0 24rpx; color: var(--makeup-secondary); font-size: 14px; line-height: 1.8; }
</style>

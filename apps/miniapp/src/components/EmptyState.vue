<script setup lang="ts">
withDefaults(defineProps<{ title: string; description: string; action?: string }>(), { action: '' })
defineEmits<{ action: [] }>()
</script>
<template>
  <view class="empty"><view class="empty__mark"><view class="empty__arc" /></view><text class="empty__title">{{ title }}</text><text class="empty__description">{{ description }}</text><button v-if="action" class="empty__action" @tap="$emit('action')">{{ action }}</button></view>
</template>
<style scoped lang="scss">
.empty { padding: 96rpx 32rpx; display: flex; flex-direction: column; align-items: center; text-align: center; }
.empty__mark { width: 96rpx; height: 96rpx; display: flex; align-items: center; justify-content: center; border: 1rpx solid var(--aphro-line); border-radius: 50%; }
.empty__arc { width: 42rpx; height: 24rpx; border: 2rpx solid var(--aphro-gold); border-top-left-radius: 42rpx; border-top-right-radius: 42rpx; border-bottom: 0; }
.empty__title { margin-top: 28rpx; font-family: "Songti SC", STSong, serif; font-size: 32rpx; }
.empty__description { max-width: 500rpx; margin-top: 12rpx; color: var(--aphro-muted); font-size: 24rpx; }
.empty__action { min-height: 88rpx; margin-top: 28rpx; padding: 0 32rpx; border: 1rpx solid var(--aphro-graphite); border-radius: 14rpx; background: transparent; color: var(--aphro-graphite); font-size: 25rpx; }
</style>


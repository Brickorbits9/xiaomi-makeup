<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
withDefaults(defineProps<{ title: string; description: string; action?: string }>(), { action: '' })
defineEmits<{ action: [] }>()
</script>
<template><view class="empty" role="status"><XiamiIcon name="image" tone="muted" :size="32" /><text class="empty__title">{{ title }}</text><text class="empty__description">{{ description }}</text><button v-if="action" class="empty__action" @tap="$emit('action')">{{ action }}</button></view></template>
<style scoped lang="scss">
.empty { padding: 40px 16px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.empty__title { margin-top: 16px; font-size: 17px; font-weight: 600; }
.empty__description { max-width: 280px; margin-top: 8px; color: var(--makeup-secondary); font-size: 14px; line-height: 1.65; }
.empty__action { min-height: 44px; margin-top: 20px; padding: 10px 20px; border: 1px solid var(--makeup-border); border-radius: 8px; background: transparent; color: var(--makeup-primary); font-size: 15px; }
</style>

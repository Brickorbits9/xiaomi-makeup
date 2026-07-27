<script setup lang="ts">
withDefaults(
  defineProps<{ variant?: 'primary' | 'secondary' | 'danger' | 'text'; block?: boolean; loading?: boolean; disabled?: boolean; openType?: string }>(),
  { variant: 'primary', block: true, loading: false, disabled: false, openType: '' },
)
defineEmits<{ tap: [] }>()
</script>

<template>
  <button class="button" :class="[`button--${variant}`, { 'button--block': block }]" :disabled="disabled || loading" :loading="loading" :open-type="openType" @tap="$emit('tap')"><slot /></button>
</template>

<style scoped lang="scss">
.button { min-height: 100rpx; margin: 0; padding: 20rpx 36rpx; border-radius: 16rpx; display: inline-flex; align-items: center; justify-content: center; font-size: 28rpx; font-weight: 600; letter-spacing: 1rpx; line-height: 1.2; }
.button--block { width: 100%; }
.button--primary { background: var(--aphro-graphite); color: var(--aphro-paper); }
.button--secondary { border: 1rpx solid var(--aphro-graphite); background: transparent; color: var(--aphro-graphite); }
.button--danger { background: var(--aphro-risk); color: var(--aphro-paper); }
.button--text { min-height: 88rpx; padding: 12rpx; background: transparent; color: var(--aphro-muted); font-weight: 500; }
.button[disabled] { opacity: 0.48; }
</style>


<script setup lang="ts">
import BrandSignature from './BrandSignature.vue'

withDefaults(defineProps<{ label?: string; variant?: 'page' | 'inline' | 'button' }>(), { label: '正在准备内容', variant: 'page' })
</script>

<template>
  <view class="brand-loading" :class="`brand-loading--${variant}`" role="status" :aria-label="label || '正在处理，请稍候'" aria-live="polite" aria-busy="true">
    <BrandSignature :compact="variant !== 'page'" :layout="variant === 'page' ? 'stack' : 'inline'" />
    <text v-if="label && variant !== 'button'" class="brand-loading__label">{{ label }}</text>
  </view>
</template>

<style scoped lang="scss">
.brand-loading { width: 100%; min-width: 0; box-sizing: border-box; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 14px; color: var(--makeup-secondary); text-align: center; }
.brand-loading--page { min-height: 192px; padding: 28px 16px; }
.brand-loading__label { display: block; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
.brand-loading--inline { padding: 14px 0; gap: 7px; align-items: flex-start; text-align: left; }
.brand-loading--inline .brand-loading__label { font-size: 13px; }
.brand-loading--button { width: 132px; max-width: 100%; min-height: 32px; padding: 0; }
</style>

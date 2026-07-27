<script setup lang="ts">
withDefaults(defineProps<{ label: string; tone?: 'gold' | 'success' | 'risk' | 'muted' }>(), { tone: 'muted' })
</script>
<template><text class="badge" :class="`badge--${tone}`">{{ label }}</text></template>
<style scoped lang="scss">
.badge { display: inline-flex; align-items: center; min-height: 48rpx; padding: 6rpx 16rpx; border-radius: 999rpx; font-size: 21rpx; font-weight: 600; }
.badge--gold { background: rgba(181, 154, 106, 0.14); color: #80683e; }
.badge--success { background: rgba(104, 117, 100, 0.14); color: #536050; }
.badge--risk { background: rgba(146, 119, 117, 0.14); color: var(--aphro-risk); }
.badge--muted { background: rgba(111, 107, 101, 0.1); color: var(--aphro-muted); }
</style>


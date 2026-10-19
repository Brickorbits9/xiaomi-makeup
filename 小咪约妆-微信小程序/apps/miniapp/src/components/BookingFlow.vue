<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
withDefaults(defineProps<{ active?: number }>(), { active: 1 })
const steps = [{ title: '浏览作品', icon: 'image' }, { title: '微信联络', icon: 'phone' }, { title: '回来预约', icon: 'calendar' }]
</script>
<template><view class="booking-flow"><view v-for="(step, index) in steps" :key="step.title" :class="{ active: index + 1 === active, done: index + 1 < active }" :aria-label="`${step.title}${index + 1 === active ? '，当前步骤' : index + 1 < active ? '，已完成' : ''}`"><XiamiIcon :name="index + 1 < active ? 'check' : step.icon" :tone="index + 1 <= active ? 'primary' : 'muted'" :size="20" /><text>{{ step.title }}</text></view></view></template>
<style scoped lang="scss">
.booking-flow { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12rpx; margin: 24rpx 0 32rpx; }
.booking-flow > view { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12rpx; color: var(--makeup-secondary); font-size: 13px; white-space: nowrap; }
.booking-flow .active { color: var(--makeup-primary); font-weight: 700; }
</style>

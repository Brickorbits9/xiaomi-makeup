<script setup lang="ts">
import type { MakeupDemand } from '@makeup-tool/contracts'
defineProps<{ demand: MakeupDemand; areaName?: string }>()
</script>

<template>
  <view class="confirmed-demand" role="status">
    <text class="confirmed-demand__title">已确认的妆造需求</text>
    <text>{{ areaName ? `${areaName} · ` : '' }}{{ demand.scene }} · 共 {{ demand.people }} 人</text>
    <text>{{ demand.style || '风格待商量' }} · {{ demand.budgetPerPerson === undefined ? '预算待商量' : `每人服务基价预算 ¥${demand.budgetPerPerson}` }}</text>
    <text v-if="demand.date || demand.finishTime">{{ demand.date || '日期待定' }}{{ demand.finishTime ? ` · 最晚 ${demand.finishTime} 完成` : '' }}</text>
    <text v-if="demand.needsHair !== undefined || demand.onSite !== undefined">{{ [demand.needsHair === true ? '需要发型' : demand.needsHair === false ? '只需妆面' : '', demand.onSite === true ? '需要上门' : demand.onSite === false ? '无需上门' : ''].filter(Boolean).join(' · ') }}</text>
    <text v-if="demand.notes" class="confirmed-demand__notes">{{ demand.notes }}</text>
  </view>
</template>

<style scoped lang="scss">
.confirmed-demand { margin: 20rpx 0; padding: 20rpx 24rpx; display: flex; flex-direction: column; gap: 8rpx; border-left: 3rpx solid var(--makeup-primary); background: var(--makeup-soft); color: var(--makeup-secondary); font-size: 13px; line-height: 1.65; }
.confirmed-demand__title { color: var(--makeup-primary); font-size: 15px; font-weight: 700; }
.confirmed-demand__notes { overflow-wrap: anywhere; }
</style>

<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
import type { ServiceItem } from '@makeup-tool/contracts'
defineProps<{ service: ServiceItem }>()
</script>

<template>
  <view class="service-details">
    <view class="service-details__heading"><text>{{ service.name || '服务项目' }}</text><text>{{ service.referencePrice > 0 ? `参考 ¥${service.referencePrice}/${service.priceUnit || '次'}` : '费用待确认' }}</text></view>
    <text v-if="service.description" class="service-details__description">{{ service.description }}</text>
    <view class="service-details__facts">
      <view><view class="service-details__label"><XiamiIcon name="clock" tone="muted" :size="18" /><text>时长</text></view><text>{{ service.durationMinutes ? `${service.durationMinutes} 分钟` : '待确认' }}</text></view>
      <view><view class="service-details__label"><XiamiIcon name="location" tone="muted" :size="18" /><text>上门</text></view><text>{{ service.supportsOnSite === true ? '可上门' : service.supportsOnSite === false ? '不提供上门' : '待确认' }}</text></view>
      <view><view class="service-details__label"><XiamiIcon name="users" tone="muted" :size="18" /><text>人数上限</text></view><text>{{ service.maxPeople ? `${service.maxPeople} 人` : '待确认' }}</text></view>
      <view class="service-details__inclusions"><view class="service-details__label"><XiamiIcon name="brush" tone="muted" :size="18" /><text>包含项目</text></view><text>{{ service.inclusions?.length ? service.inclusions.join(' / ') : '待确认' }}</text></view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.service-details { padding: 24rpx 0; }
.service-details__heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8rpx 16rpx; }
.service-details__heading text:first-child { font-size: 15px; font-weight: 700; }
.service-details__heading text:last-child { font-size: 14px; font-weight: 650; }
.service-details__description { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 13px; }
.service-details__facts { margin-top: 16rpx; display: grid; grid-template-columns: 1fr 1fr; gap: 12rpx 20rpx; }
.service-details__facts > view { display: flex; flex-direction: column; gap: 2rpx; font-size: 13px; }
.service-details__facts > view text:first-child { color: var(--makeup-secondary); font-size: 13px; }
.service-details__inclusions { grid-column: 1 / -1; }
.service-details__facts { gap: 24rpx; }
.service-details__facts > view { gap: 12rpx; font-size: 15px; }
.service-details__label { display: flex; align-items: center; gap: 12rpx; color: var(--makeup-secondary); }
.service-details__label > text { font-size: 13px; }
</style>

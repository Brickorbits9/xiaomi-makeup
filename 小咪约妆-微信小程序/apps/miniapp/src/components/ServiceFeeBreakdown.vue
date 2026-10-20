<script setup lang="ts">
import type { ServiceFeeEstimate } from '@makeup-tool/contracts'
import { formatServiceFeeAmount } from '@makeup-tool/validation'

interface Props
{
  estimate?: ServiceFeeEstimate | null | undefined
  role?: 'consumer' | 'artist'
  compact?: boolean
}

withDefaults(defineProps<Props>(),
{
  estimate: null,
  role: 'consumer',
  compact: false,
})
</script>

<template>
  <view class="service-fees" :class="{ 'service-fees--compact': compact }">
    <text class="service-fees__title">服务费明细</text>
    <text class="service-fees__rule">按成交服务基价，消费者和化妆师各承担 5% 平台服务费。</text>
    <template v-if="estimate">
      <view class="service-fees__row"><text>参考服务基价{{ estimate.quantity > 1 ? `（${estimate.quantity} 人）` : '' }}</text><text>¥{{ formatServiceFeeAmount(estimate.breakdown.baseAmountCents) }}</text></view>
      <view v-if="role === 'consumer' || !compact" class="service-fees__row"><text>消费者服务费 · 5%</text><text>+ ¥{{ formatServiceFeeAmount(estimate.breakdown.consumerFeeCents) }}</text></view>
      <view v-if="role === 'artist' || !compact" class="service-fees__row"><text>化妆师服务费 · 5%</text><text>− ¥{{ formatServiceFeeAmount(estimate.breakdown.artistFeeCents) }}</text></view>
      <view class="service-fees__row service-fees__total"><text>{{ role === 'artist' ? '化妆师预计所得' : '消费者预计应付' }}</text><text>¥{{ formatServiceFeeAmount(role === 'artist' ? estimate.breakdown.artistReceivableCents : estimate.breakdown.consumerPayableCents) }}</text></view>
      <text class="service-fees__note">按参考价估算，以双方确认的整单服务基价为准。当前未开通在线支付。</text>
    </template>
    <text v-else class="service-fees__note">请先与化妆师确认本次服务总价；多人非按人计价的服务需确认整单基价。当前未开通在线支付。</text>
  </view>
</template>

<style scoped lang="scss">
.service-fees
{
  margin-top: 24rpx;
  padding: 24rpx 0;
  border-top: 1px solid var(--makeup-border);
}
.service-fees__title
{
  display: block;
  color: var(--makeup-text);
  font-size: 15px;
  font-weight: 700;
}
.service-fees__rule, .service-fees__note
{
  display: block;
  margin-top: 12rpx;
  color: var(--makeup-secondary);
  font-size: 12px;
  line-height: 1.7;
}
.service-fees__row
{
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16rpx;
  margin-top: 12rpx;
  color: var(--makeup-secondary);
  font-size: 13px;
}
.service-fees__row > text:last-child
{
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.service-fees__total
{
  margin-top: 18rpx;
  color: var(--makeup-sage-deep);
  font-size: 15px;
  font-weight: 700;
}
.service-fees--compact
{
  padding-bottom: 0;
}
</style>

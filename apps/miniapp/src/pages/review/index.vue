<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import type { ReviewDimensions } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import OrderSummaryCard from '@/components/OrderSummaryCard.vue'
import { useAphroStore } from '@/stores/aphro'

const store = useAphroStore()
const orderId = ref('')
const order = computed(() => store.getOrder(orderId.value))
const content = ref('')
const scores = reactive<ReviewDimensions>({ makeup: 5, communication: 5, punctuality: 5, recommendation: 5 })
const dimensions: Array<{ key: keyof ReviewDimensions; label: string; hint: string }> = [
  { key: 'makeup', label: '妆造效果', hint: '是否符合参考与场景需要' }, { key: 'communication', label: '沟通体验', hint: '需求确认是否清楚友善' },
  { key: 'punctuality', label: '守时程度', hint: '是否按约定时间履约' }, { key: 'recommendation', label: '整体推荐', hint: '是否愿意再次预约' },
]
onLoad((options) => { orderId.value = typeof options?.orderId === 'string' ? options.orderId : '' })

function submit() {
  try {
    store.submitReview(orderId.value, { ...scores }, content.value)
    uni.showToast({ title: '评价已提交', icon: 'success' })
    setTimeout(() => uni.switchTab({ url: '/pages/orders/index' }), 500)
  } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '提交失败', icon: 'none' }) }
}
</script>
<template>
  <view class="page review-page">
    <AphroHeader back title="服务评价" eyebrow="REVIEW" />
    <template v-if="order">
      <OrderSummaryCard compact :order="order" :artist="store.getArtist(order.artistId)" :service="store.getService(order.serviceId)" :slot="store.getSlot(order.slotId)" />
      <view class="review-intro"><text>一次真实评价，同时回答审美与可靠性。</text><text>只有完成订单可以评价，且一单仅一次。</text></view>
      <view v-for="dimension in dimensions" :key="dimension.key" class="rating"><view><text class="rating__label">{{ dimension.label }}</text><text class="rating__hint">{{ dimension.hint }}</text></view><view class="rating__stars"><button v-for="score in 5" :key="score" :class="{ active: score <= scores[dimension.key] }" @tap="scores[dimension.key] = score">✦</button></view></view>
      <text class="field-label">写下体验（可选）</text><textarea v-model="content" class="textarea" maxlength="500" placeholder="妆造效果、沟通、守时或准备建议……" />
      <view class="sticky-action"><AphroButton @tap="submit">确认完成并提交评价</AphroButton></view>
    </template>
    <EmptyState v-else title="暂时不能评价" description="只有待评价订单可以进入此页面。" />
  </view>
</template>
<style scoped lang="scss">
.review-page { padding-bottom: calc(170rpx + var(--aphro-safe-bottom)); }.review-page > :deep(.summary) { margin-top: 24rpx; }.review-intro { padding: 36rpx 0; color: var(--aphro-muted); font-size: 23rpx; }.review-intro text { display: block; }.review-intro text:first-child { color: var(--aphro-graphite); font-family: "Songti SC", STSong, serif; font-size: 31rpx; }
.rating { min-height: 142rpx; padding: 26rpx 0; display: flex; align-items: center; gap: 20rpx; border-top: 1rpx solid var(--aphro-line); }.rating > view:first-child { flex: 1; }.rating__label { display: block; font-family: "Songti SC", STSong, serif; font-size: 29rpx; }.rating__hint { display: block; margin-top: 5rpx; color: var(--aphro-muted); font-size: 20rpx; }.rating__stars { display: flex; }.rating__stars button { width: 56rpx; height: 72rpx; margin: 0; padding: 0; background: transparent; color: var(--aphro-line); font-size: 29rpx; }.rating__stars button.active { color: var(--aphro-gold); }
</style>


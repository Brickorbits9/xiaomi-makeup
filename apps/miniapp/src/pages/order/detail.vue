<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { OrderStatus, PaymentMockStatus, UserRole } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import OrderSummaryCard from '@/components/OrderSummaryCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { currency, paymentStatusLabel, shortDate } from '@/utils/format'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const orderId = ref('')
const order = computed(() => store.getOrder(orderId.value))
const artist = computed(() => order.value ? store.getArtist(order.value.artistId) : undefined)
const service = computed(() => order.value ? store.getService(order.value.serviceId) : undefined)
const slot = computed(() => order.value ? store.getSlot(order.value.slotId) : undefined)
const isArtist = computed(() => store.activeRole === UserRole.ARTIST)
onLoad((options) => { orderId.value = typeof options?.id === 'string' ? options.id : '' })

function action(run: () => void, success: string) {
  try { run(); uni.showToast({ title: success, icon: 'none' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '操作失败', icon: 'none' }) }
}

function cancel() {
  uni.showModal({ title: '取消预约', editable: true, placeholderText: '请简要填写取消原因', confirmText: '确认取消', confirmColor: '#927775', success: (result) => { if (result.confirm) action(() => store.cancelOrder(orderId.value, result.content || '行程发生变化'), '订单已取消，档期已释放') } })
}
const confirmCurrent = () => action(() => store.confirmOrder(orderId.value), '订单已确认，档期已锁定')
const payCurrent = () => action(() => store.payMockDeposit(orderId.value), '测试定金状态已更新')
const startCurrent = () => action(() => store.startService(orderId.value), '服务已开始')
const completeCurrent = () => action(() => store.completeService(orderId.value), '已发起完成确认')
</script>
<template>
  <view class="page order-page">
    <AphroHeader back title="订单详情" eyebrow="ORDER" />
    <template v-if="order">
      <OrderSummaryCard :order="order" :artist="artist" :service="service" :slot="slot" />
      <view class="test-banner">此订单为 MVP 演示数据。定金、退款与费用状态均不产生真实资金交易。</view>
      <view class="order-section"><text class="order-section__title">预约需求</text><view class="facts"><view><text>场景</text><text>{{ order.requirement.scene }}</text></view><view><text>人数</text><text>{{ order.requirement.peopleCount }} 人</text></view><view><text>风格</text><text>{{ order.requirement.style }}</text></view><view><text>服装 / 角色</text><text>{{ order.requirement.roleAndOutfit || '未填写' }}</text></view><view><text>地点偏好</text><text>{{ order.requirement.areaPreference }}</text></view><view><text>过敏说明</text><text>{{ order.requirement.allergyNotes || '无' }}</text></view></view></view>
      <view class="order-section"><view class="order-section__heading"><text class="order-section__title">费用与模拟定金</text><StatusBadge :label="paymentStatusLabel[order.paymentMockStatus]" :tone="order.paymentMockStatus === PaymentMockStatus.DEPOSIT_SIMULATED ? 'success' : 'gold'" /></view><view class="pricing"><view><text>服务起价</text><text>{{ currency(order.pricing.servicePrice) }}</text></view><view><text>加项预估</text><text>{{ order.pricing.addonEstimate ? currency(order.pricing.addonEstimate) : '待确认' }}</text></view><view class="pricing__total"><text>模拟定金（10%）</text><text>{{ currency(order.pricing.mockDeposit) }}</text></view></view></view>
      <view class="order-section"><text class="order-section__title">线下安全</text><text class="order-section__body">确认前仅展示片区。具体见面地点请在订单会话中确认；首次交易建议选择校内公共区域或正规工作室。</text></view>
      <view class="actions">
        <AphroButton variant="secondary" @tap="navigate('/pages/chat/index', { orderId: order.id })">进入订单会话</AphroButton>
        <template v-if="isArtist && order.status === OrderStatus.PENDING"><AphroButton @tap="confirmCurrent">确认并锁定档期</AphroButton><AphroButton variant="danger" @tap="cancel">拒绝预约</AphroButton></template>
        <AphroButton v-if="!isArtist && order.status === OrderStatus.CONFIRMED && order.paymentMockStatus === PaymentMockStatus.NOT_STARTED" @tap="payCurrent">模拟支付定金</AphroButton>
        <AphroButton v-if="isArtist && order.status === OrderStatus.CONFIRMED" @tap="startCurrent">开始服务</AphroButton>
        <AphroButton v-if="isArtist && order.status === OrderStatus.IN_SERVICE" @tap="completeCurrent">发起完成</AphroButton>
        <AphroButton v-if="!isArtist && order.status === OrderStatus.COMPLETED" @tap="navigate('/pages/review/index', { orderId: order.id })">确认完成并评价</AphroButton>
        <AphroButton v-if="[OrderStatus.PENDING, OrderStatus.CONFIRMED].includes(order.status)" variant="text" @tap="cancel">取消预约</AphroButton>
      </view>
      <view v-if="order.cancelReason" class="cancel-record"><text>取消记录</text><text>{{ order.cancelReason }} · {{ order.updatedAt.slice(0, 10) }}</text></view>
    </template>
    <EmptyState v-else title="订单不存在" description="订单可能已被删除，或当前身份没有访问权限。" />
  </view>
</template>
<style scoped lang="scss">
.order-page { padding-bottom: 60rpx; }.order-page > :deep(.summary) { margin-top: 24rpx; }.order-section { padding: 40rpx 0; border-bottom: 1rpx solid var(--aphro-line); }.order-section__heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }.order-section__title { display: block; margin-bottom: 24rpx; font-family: "Songti SC", STSong, serif; font-size: 33rpx; }.order-section__heading .order-section__title { margin-bottom: 0; }.order-section__body { color: var(--aphro-muted); font-size: 24rpx; line-height: 1.75; }.facts view, .pricing view { min-height: 72rpx; display: flex; align-items: flex-start; gap: 24rpx; }.facts view text:first-child, .pricing view text:first-child { width: 150rpx; flex: none; color: var(--aphro-muted); font-size: 22rpx; }.facts view text:last-child, .pricing view text:last-child { flex: 1; text-align: right; font-size: 24rpx; }.pricing__total { padding-top: 12rpx; border-top: 1rpx solid var(--aphro-line); font-weight: 600; }.actions { padding-top: 36rpx; display: flex; flex-direction: column; gap: 16rpx; }.cancel-record { margin-top: 28rpx; padding: 22rpx; border-left: 4rpx solid var(--aphro-risk); background: rgba(146,119,117,.08); color: var(--aphro-muted); font-size: 22rpx; }.cancel-record text { display: block; }.cancel-record text:first-child { margin-bottom: 6rpx; color: var(--aphro-risk); font-weight: 600; }
</style>

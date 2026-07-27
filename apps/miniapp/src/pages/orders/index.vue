<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { OrderStatus, UserRole } from '@aphro/contracts'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import OrderSummaryCard from '@/components/OrderSummaryCard.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const uniApi = uni
const { activeRole } = storeToRefs(store)
const tabs = [{ label: '全部', value: '' }, { label: '待确认', value: OrderStatus.PENDING }, { label: '进行中', value: 'ACTIVE' }, { label: '待评价', value: OrderStatus.COMPLETED }, { label: '已结束', value: 'ENDED' }]
const active = ref('')
const roleOrders = computed(() => activeRole.value === UserRole.ARTIST ? store.orders.filter((order) => order.artistId === store.managedArtistId) : store.orders.filter((order) => order.consumerId === store.currentUser.id))
const filtered = computed(() => roleOrders.value.filter((order) => {
  if (!active.value) return true
  if (active.value === 'ACTIVE') return [OrderStatus.CONFIRMED, OrderStatus.IN_SERVICE].includes(order.status)
  if (active.value === 'ENDED') return [OrderStatus.CLOSED, OrderStatus.CANCELLED].includes(order.status)
  return order.status === active.value
}))
onShow(() => store.hydrate())
</script>
<template>
  <view class="page page--tab">
    <AphroHeader title="我的预约" :eyebrow="activeRole === UserRole.ARTIST ? 'STUDIO ORDERS' : 'BOOKINGS'" />
    <view class="role-note"><text>{{ activeRole === UserRole.ARTIST ? '妆造师工作视角' : '消费者预约视角' }}</text><button @tap="uniApi.switchTab({ url: '/pages/profile/index' })">在“我的”切换演示身份</button></view>
    <scroll-view class="tabs" scroll-x :show-scrollbar="false"><view class="tabs__row"><button v-for="tab in tabs" :key="tab.value" :class="{ active: active === tab.value }" @tap="active = tab.value">{{ tab.label }}</button></view></scroll-view>
    <view v-if="filtered.length" class="orders"><OrderSummaryCard v-for="order in filtered" :key="order.id" :order="order" :artist="store.getArtist(order.artistId)" :service="store.getService(order.serviceId)" :slot="store.getSlot(order.slotId)" @open="navigate('/pages/order/detail', { id: order.id })" /></view>
    <EmptyState v-else title="这里还没有预约" :description="activeRole === UserRole.ARTIST ? '完善服务和档期后，新的预约会出现在这里。' : '从喜欢的作品进入妆造师主页，选择真实可约档期。'" action="去发现" @action="uniApi.switchTab({ url: '/pages/discover/index' })" />
  </view>
</template>
<style scoped lang="scss">
.role-note { min-height: 88rpx; margin: 18rpx 0 20rpx; padding: 0 20rpx; display: flex; align-items: center; justify-content: space-between; border-left: 4rpx solid var(--aphro-gold); background: rgba(181,154,106,.08); color: var(--aphro-muted); font-size: 22rpx; }.role-note button { min-height: 72rpx; margin: 0; padding: 0; background: transparent; color: var(--aphro-gold); font-size: 21rpx; }
.tabs { width: calc(100% + 40rpx); }.tabs__row { display: flex; gap: 8rpx; padding-right: 40rpx; border-bottom: 1rpx solid var(--aphro-line); }.tabs button { flex: none; min-height: 82rpx; margin: 0; padding: 0 20rpx; border-bottom: 3rpx solid transparent; background: transparent; color: var(--aphro-muted); font-size: 24rpx; }.tabs button.active { border-color: var(--aphro-gold); color: var(--aphro-graphite); font-weight: 600; }.orders { padding-top: 28rpx; display: flex; flex-direction: column; gap: 20rpx; }
</style>

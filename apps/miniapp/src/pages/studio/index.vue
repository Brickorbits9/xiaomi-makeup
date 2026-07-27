<script setup lang="ts">
import { computed } from 'vue'
import { OrderStatus, UserRole } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import OrderSummaryCard from '@/components/OrderSummaryCard.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'
import { shortDate } from '@/utils/format'

const store = useAphroStore()
const uniApi = uni
const allowed = computed(() => store.activeRole === UserRole.ARTIST)
const artist = computed(() => store.getArtist(store.managedArtistId))
const artistOrders = computed(() => store.orders.filter((order) => order.artistId === store.managedArtistId))
const pending = computed(() => artistOrders.value.filter((order) => order.status === OrderStatus.PENDING))
const upcoming = computed(() => artistOrders.value.filter((order) => [OrderStatus.CONFIRMED, OrderStatus.IN_SERVICE].includes(order.status)))
const schedule = computed(() => [...upcoming.value].sort((a, b) => (store.getSlot(a.slotId)?.date ?? '').localeCompare(store.getSlot(b.slotId)?.date ?? '')).slice(0, 3))
const slots = computed(() => store.slots.filter((slot) => slot.artistId === store.managedArtistId && slot.status === 'AVAILABLE'))
</script>
<template>
  <view class="page studio-page">
    <AphroHeader back title="我的工作室" eyebrow="STUDIO" />
    <template v-if="allowed && artist">
      <view class="studio-hero"><text class="eyebrow">GOOD DAY, {{ artist.displayName.toUpperCase() }}</text><text class="studio-hero__title">今天，先处理会影响履约的事</text><text class="studio-hero__body">订单与档期优先于累计数据。确认预约后，系统才会锁定时段。</text></view>
      <view class="metrics"><view><text>{{ pending.length }}</text><text>待确认</text></view><view><text>{{ upcoming.length }}</text><text>进行中</text></view><view><text>{{ slots.length }}</text><text>开放档期</text></view></view>
      <view class="quick-actions"><button @tap="navigate('/pages/studio/content', { tab: 'post' })"><text>＋</text><text>发布作品</text></button><button @tap="navigate('/pages/studio/availability')"><text>◴</text><text>设置档期</text></button><button @tap="uniApi.switchTab({ url: '/pages/orders/index' })"><text>▤</text><text>订单管理</text></button></view>
      <view class="section-heading"><view><text class="eyebrow">TODAY & NEXT</text><text class="section-heading__title">近期安排</text></view></view>
      <view v-if="schedule.length" class="schedule"><view v-for="order in schedule" :key="order.id" class="schedule__item" @tap="navigate('/pages/order/detail', { id: order.id })"><view><text>{{ store.getSlot(order.slotId) ? shortDate(store.getSlot(order.slotId)?.date || '') : '时间待确认' }}</text><text>{{ store.getSlot(order.slotId)?.startAt }}–{{ store.getSlot(order.slotId)?.endAt }} · {{ store.getService(order.serviceId)?.name }}</text></view><text>›</text></view></view><EmptyState v-else title="近期没有已确认安排" description="确认预约后，时间会自动进入这里并锁定档期。" />
      <view class="section-heading"><view><text class="eyebrow">TO DO</text><text class="section-heading__title">待确认预约</text></view><button class="section-heading__more" @tap="uniApi.switchTab({ url: '/pages/orders/index' })">全部订单 ›</button></view>
      <view v-if="pending.length" class="pending"><OrderSummaryCard v-for="order in pending" :key="order.id" :order="order" :artist="artist" :service="store.getService(order.serviceId)" :slot="store.getSlot(order.slotId)" @open="navigate('/pages/order/detail', { id: order.id })" /></view><EmptyState v-else title="没有待确认预约" description="新的预约需求会在这里优先出现。" />
      <view class="section-heading"><view><text class="eyebrow">MANAGEMENT</text><text class="section-heading__title">工作室管理</text></view></view>
      <view class="management"><button @tap="navigate('/pages/studio/content', { tab: 'post' })"><view><text>作品管理</text><text>草稿、审核中、已发布与驳回</text></view><text>›</text></button><button @tap="navigate('/pages/studio/content', { tab: 'service' })"><view><text>服务管理</text><text>价格、时长、准备要求与状态</text></view><text>›</text></button><button @tap="navigate('/pages/studio/availability')"><view><text>档期管理</text><text>开放、休息、临时占用与订单锁定</text></view><text>›</text></button></view>
    </template>
    <EmptyState v-else title="需要认证妆造师身份" description="请从“我的”切换为妆造师演示身份，或先提交认证申请。" action="返回我的" @action="uniApi.switchTab({ url: '/pages/profile/index' })" />
  </view>
</template>
<style scoped lang="scss">
.studio-hero { margin: 0 -40rpx; padding: 50rpx 40rpx 44rpx; background: var(--aphro-stone); }.studio-hero__title { display: block; margin-top: 15rpx; font-family: "Songti SC", STSong, serif; font-size: 45rpx; }.studio-hero__body { display: block; margin-top: 16rpx; color: #625a52; font-size: 23rpx; }.metrics { margin-top: 28rpx; padding: 28rpx 0; display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 1rpx solid var(--aphro-line); }.metrics view { text-align: center; border-right: 1rpx solid var(--aphro-line); }.metrics view:last-child { border: 0; }.metrics text { display: block; }.metrics text:first-child { font-family: serif; font-size: 38rpx; }.metrics text:last-child { color: var(--aphro-muted); font-size: 20rpx; }
.quick-actions { margin-top: 28rpx; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12rpx; }.quick-actions button { min-height: 142rpx; margin: 0; padding: 18rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8rpx; border: 1rpx solid var(--aphro-line); border-radius: 14rpx; background: var(--aphro-paper); color: var(--aphro-graphite); font-size: 22rpx; }.quick-actions button text:first-child { color: var(--aphro-gold); font-size: 38rpx; }.section-heading__more { margin: 0; padding: 0; background: transparent; }.pending { display: flex; flex-direction: column; gap: 16rpx; }.management { border-top: 1rpx solid var(--aphro-line); }.management button { width: 100%; min-height: 120rpx; margin: 0; padding: 0; display: flex; align-items: center; border-bottom: 1rpx solid var(--aphro-line); background: transparent; text-align: left; }.management button view { flex: 1; }.management button view text { display: block; }.management button view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 29rpx; }.management button view text:last-child { margin-top: 5rpx; color: var(--aphro-muted); font-size: 21rpx; }.management button > text { color: var(--aphro-gold); font-family: serif; font-size: 42rpx; }
.schedule { border-top: 1rpx solid var(--aphro-line); }.schedule__item { min-height: 116rpx; display: flex; align-items: center; gap: 20rpx; border-bottom: 1rpx solid var(--aphro-line); }.schedule__item > view { flex: 1; }.schedule__item > view text { display: block; }.schedule__item > view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 28rpx; }.schedule__item > view text:last-child { margin-top: 6rpx; color: var(--aphro-muted); font-size: 21rpx; }.schedule__item > text { color: var(--aphro-gold); font-family: serif; font-size: 42rpx; }
</style>

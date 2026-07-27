<script setup lang="ts">
import { computed } from 'vue'
import { UserRole } from '@aphro/contracts'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'
import { orderStatusLabel } from '@/utils/format'

const store = useAphroStore()
const uniApi = uni
const { activeRole } = storeToRefs(store)
const conversations = computed(() => {
  const visible = activeRole.value === UserRole.ARTIST ? store.orders.filter((order) => order.artistId === store.managedArtistId) : store.orders.filter((order) => order.consumerId === store.currentUser.id)
  return visible.map((order) => ({ order, artist: store.getArtist(order.artistId), service: store.getService(order.serviceId), last: store.orderMessages(order.id).at(-1) })).filter((item) => item.last)
})
</script>
<template>
  <view class="page page--tab">
    <AphroHeader title="订单消息" eyebrow="ORDER MESSAGES" />
    <view class="boundary"><text class="boundary__mark">⌁</text><view><text>消息只属于订单</text><text>没有开放式私信。订单状态、服务和档期始终与会话一起显示。</text></view></view>
    <view v-if="conversations.length" class="conversations"><view v-for="item in conversations" :key="item.order.id" class="conversation" @tap="navigate('/pages/chat/index', { orderId: item.order.id })"><view class="conversation__avatar" :class="`conversation__avatar--${item.artist?.coverTone || 'stone'}`">{{ item.artist?.displayName.slice(0, 1) || 'A' }}</view><view class="conversation__body"><view class="conversation__top"><text class="conversation__name">{{ activeRole === UserRole.ARTIST ? '预约用户' : item.artist?.displayName }}</text><text class="conversation__time">{{ item.last?.createdAt.slice(11, 16) }}</text></view><text class="conversation__service">{{ item.service?.name }}</text><text class="conversation__last">{{ item.last?.type === 'IMAGE' ? '[图片]' : item.last?.content }}</text></view><StatusBadge :label="orderStatusLabel[item.order.status]" :tone="item.order.status === 'CANCELLED' ? 'risk' : 'gold'" /></view></view>
    <EmptyState v-else title="暂无订单消息" description="创建预约需求后，订单会话会自动出现在这里。" action="去发现" @action="uniApi.switchTab({ url: '/pages/discover/index' })" />
  </view>
</template>
<style scoped lang="scss">
.boundary { margin: 24rpx 0 22rpx; padding: 24rpx; display: flex; align-items: center; gap: 22rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); }.boundary__mark { color: var(--aphro-gold); font-size: 48rpx; }.boundary view { flex: 1; }.boundary text { display: block; }.boundary view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 28rpx; }.boundary view text:last-child { margin-top: 5rpx; color: var(--aphro-muted); font-size: 21rpx; }
.conversations { border-top: 1rpx solid var(--aphro-line); }.conversation { min-height: 154rpx; padding: 24rpx 0; display: flex; align-items: center; gap: 18rpx; border-bottom: 1rpx solid var(--aphro-line); }.conversation__avatar { width: 82rpx; height: 82rpx; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--aphro-stone); color: var(--aphro-paper); font-family: serif; }.conversation__body { flex: 1; min-width: 0; }.conversation__top { display: flex; align-items: center; }.conversation__name { flex: 1; font-family: "Songti SC", STSong, serif; font-size: 28rpx; }.conversation__time { color: var(--aphro-muted); font-size: 19rpx; }.conversation__service { display: block; margin-top: 3rpx; color: var(--aphro-gold); font-size: 20rpx; }.conversation__last { display: block; margin-top: 6rpx; overflow: hidden; color: var(--aphro-muted); font-size: 22rpx; text-overflow: ellipsis; white-space: nowrap; }
</style>

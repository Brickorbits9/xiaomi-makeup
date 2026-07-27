<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { RiskFlag } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import OrderSummaryCard from '@/components/OrderSummaryCard.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const orderId = ref('')
const draft = ref('')
const bottomAnchor = ref('bottom')
const order = computed(() => store.getOrder(orderId.value))
const artist = computed(() => order.value ? store.getArtist(order.value.artistId) : undefined)
const service = computed(() => order.value ? store.getService(order.value.serviceId) : undefined)
const slot = computed(() => order.value ? store.getSlot(order.value.slotId) : undefined)
const messages = computed(() => store.orderMessages(orderId.value))
const readonly = computed(() => order.value ? ['CANCELLED', 'CLOSED'].includes(order.value.status) : true)
onLoad((options) => { orderId.value = typeof options?.orderId === 'string' ? options.orderId : '' })

async function scrollBottom() {
  bottomAnchor.value = ''
  await nextTick()
  bottomAnchor.value = 'bottom'
}

function submit() {
  try {
    const message = store.sendMessage(orderId.value, draft.value)
    draft.value = ''
    if (message.riskFlags.length) uni.showModal({ title: '请在平台内沟通', content: '检测到可能的联系方式或外链。消息已发送并标记复核，建议只在订单内确认需求与地点。', showCancel: false, confirmText: '知道了' })
    void scrollBottom()
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '发送失败', icon: 'none' })
  }
}

function chooseImage() {
  uni.chooseImage({ count: 1, sizeType: ['compressed'], success: ({ tempFilePaths }) => {
    const path = tempFilePaths[0]
    if (!path) return
    try { store.sendMessage(orderId.value, path, 'IMAGE'); void scrollBottom() } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '发送失败', icon: 'none' }) }
  } })
}
</script>
<template>
  <view class="chat-page">
    <view class="chat-page__header"><AphroHeader back :title="artist?.displayName || '订单会话'" eyebrow="ORDER CHAT" /></view>
    <template v-if="order">
      <view class="chat-page__summary"><OrderSummaryCard compact :order="order" :artist="artist" :service="service" :slot="slot" @open="navigate('/pages/order/detail', { id: order.id })" /></view>
      <scroll-view class="messages" scroll-y :scroll-into-view="bottomAnchor" :show-scrollbar="false">
        <view class="safety-tip">请勿发送手机号、微信号、二维码或站外链接。精确见面地点仅限本订单参与者查看。</view>
        <view v-for="message in messages" :key="message.id" class="message-row" :class="{ 'message-row--mine': message.senderId === store.effectiveUserId, 'message-row--system': message.senderId === 'SYSTEM' }">
          <view v-if="message.senderId === 'SYSTEM'" class="system-message">{{ message.content }}</view>
          <view v-else class="bubble">
            <image v-if="message.type === 'IMAGE'" :src="message.content" mode="widthFix" />
            <text v-else>{{ message.content }}</text>
            <text v-if="message.riskFlags.includes(RiskFlag.CONTACT_INFO) || message.riskFlags.includes(RiskFlag.EXTERNAL_LINK)" class="bubble__risk">⚑ 可能含站外联系方式，已标记复核</text>
            <text class="bubble__time">{{ message.createdAt.slice(11, 16) }}</text>
          </view>
        </view>
        <view id="bottom" class="bottom-anchor" />
      </scroll-view>
      <view v-if="readonly" class="readonly">订单已关闭，会话仅供历史查看</view>
      <view v-else class="composer"><button class="composer__image" aria-label="发送图片" @tap="chooseImage">＋</button><input v-model="draft" confirm-type="send" placeholder="围绕本次订单沟通需求与地点" @confirm="submit" /><button class="composer__send" @tap="submit">发送</button></view>
    </template>
    <EmptyState v-else title="无法访问会话" description="只有订单参与者才能查看与发送消息。" />
  </view>
</template>
<style scoped lang="scss">
.chat-page { min-height: 100vh; background: var(--aphro-ivory); }.chat-page__header { padding: 0 40rpx; }.chat-page__summary { position: relative; z-index: 10; padding: 16rpx 24rpx; border-bottom: 1rpx solid var(--aphro-line); background: var(--aphro-paper); }.messages { height: calc(100vh - var(--status-bar-height) - 104rpx - 250rpx - 120rpx - env(safe-area-inset-bottom)); padding: 0 24rpx; }.safety-tip { margin: 24rpx 16rpx 30rpx; padding: 18rpx; border-radius: 12rpx; background: rgba(181,154,106,.09); color: var(--aphro-muted); font-size: 20rpx; text-align: center; }
.message-row { margin: 20rpx 0; padding-right: 100rpx; display: flex; }.message-row--mine { padding: 0 0 0 100rpx; justify-content: flex-end; }.message-row--system { padding: 0 30rpx; justify-content: center; }.bubble { max-width: 100%; padding: 20rpx 22rpx 14rpx; border: 1rpx solid var(--aphro-line); border-radius: 8rpx 18rpx 18rpx 18rpx; background: var(--aphro-paper); font-size: 25rpx; }.message-row--mine .bubble { border-color: var(--aphro-graphite); border-radius: 18rpx 8rpx 18rpx 18rpx; background: var(--aphro-graphite); color: var(--aphro-paper); }.bubble image { width: 360rpx; max-width: 100%; border-radius: 10rpx; }.bubble__risk { display: block; margin-top: 14rpx; padding-top: 12rpx; border-top: 1rpx solid rgba(146,119,117,.35); color: #c9aaa7; font-size: 19rpx; }.bubble__time { display: block; margin-top: 8rpx; color: var(--aphro-muted); font-size: 18rpx; text-align: right; }.message-row--mine .bubble__time { color: rgba(251,249,245,.55); }.system-message { padding: 9rpx 16rpx; border-radius: 999rpx; background: rgba(111,107,101,.09); color: var(--aphro-muted); font-size: 19rpx; text-align: center; }.bottom-anchor { height: 32rpx; }
.composer { position: fixed; z-index: 30; left: 0; right: 0; bottom: 0; min-height: 112rpx; padding: 14rpx 24rpx calc(14rpx + env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 12rpx; border-top: 1rpx solid var(--aphro-line); background: var(--aphro-paper); }.composer input { flex: 1; min-height: 84rpx; padding: 0 20rpx; border: 1rpx solid var(--aphro-line); border-radius: 14rpx; background: var(--aphro-ivory); font-size: 23rpx; }.composer button { min-height: 84rpx; margin: 0; padding: 0; border-radius: 14rpx; font-size: 23rpx; }.composer__image { width: 84rpx; border: 1rpx solid var(--aphro-line); background: transparent; color: var(--aphro-gold); font-size: 38rpx !important; }.composer__send { width: 112rpx; background: var(--aphro-graphite); color: var(--aphro-paper); }.readonly { position: fixed; left: 0; right: 0; bottom: 0; min-height: 100rpx; padding-bottom: env(safe-area-inset-bottom); display: flex; align-items: center; justify-content: center; border-top: 1rpx solid var(--aphro-line); background: var(--aphro-paper); color: var(--aphro-muted); font-size: 23rpx; }
</style>


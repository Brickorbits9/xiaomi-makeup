<script setup lang="ts">
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'

import PageIntro from '@/components/PageIntro.vue'
import { computed, ref } from 'vue'
import { BookingStatus } from '@makeup-tool/contracts'
import BookingCard from '@/components/BookingCard.vue'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'
const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const tab = ref<'active' | 'past'>('active')
const loading = ref(false)
const busyId = ref('')
const error = ref('')
const activeStatuses = [BookingStatus.REQUESTED, BookingStatus.CONFIRMED]
const items = computed(() => store.bookings.filter((item) => (tab.value === 'active') === activeStatuses.includes(item.status)).sort((a, b) => a.startAt.localeCompare(b.startAt)))
const load = usePrivatePageLoad({
  readyKey: () => store.signedIn && store.account?.phoneBound ? `${store.account.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('consumer'),
  load: loadData,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    await waitForPrivateLoads([store.loadBookings('consumer'), store.loadPublicCatalog()])
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '预约暂未加载'
  } finally {
    if (!silent) loading.value = false
  }
}
async function update(id: string, status: BookingStatus) {
  if (busyId.value) return
  await confirmAction(
    () => uni.showModal({ title: '取消这次预约？', content: '如果已与化妆师确定服务，请同时通过微信告知对方。取消记录会保留。', confirmText: '取消预约', cancelText: '保留预约' }),
    async (result) => {
      if (!result.confirm) return
      busyId.value = id
      try { await store.updateBooking(id, status, '消费者取消预约') }
      finally { busyId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '处理失败' },
  )
}
async function subscribe(id: string) { try { await store.requestBookingReminder(id); uni.showToast({ title: '提醒授权已记录', icon: 'none' }) } catch (cause) { error.value = cause instanceof Error ? cause.message : '暂时无法设置提醒' } }
function discover() { uni.switchTab({ url: '/pages/works/index' }) }
</script>
<template>
  <view class="page"><MakeupToolHeader back title="我的预约"/><PageIntro kicker="MY APPOINTMENTS" title="我的预约" description="化妆师接受后确认。" icon="calendar" /><EmptyState v-if="!store.signedIn || !store.account?.phoneBound" title="登录后查看预约" description="关联微信与手机号，保存你的预约。" action="登录与绑定" @action="navigate('/pages/account/phone', { intent: 'consumer' })"/><template v-else><GenderProfileNotice purpose="booking" /><view class="segment-tabs"><button :class="{ active: tab === 'active' }" @tap="registeredUiAction(() => { tab = 'active' })">进行中</button><button :class="{ active: tab === 'past' }" @tap="registeredUiAction(() => { tab = 'past' })">历史预约</button></view><BrandLoading v-if="loading" label="正在准备预约记录" /><EmptyState v-else-if="error" title="预约暂时没加载出来" :description="error" action="重新加载" @action="registeredUiAction(() => { load() })"/><view v-else-if="items.length" class="stack"><BookingCard v-for="item in items" :key="item.id" :booking="item" :busy="busyId === item.id" :artist-unavailable="store.catalogLoaded && !store.loading && !store.loadError && !store.getPublicArtist(item.artistId)" @update="registeredUiAction(() => { update(item.id, $event) })" @remind="registeredUiAction(() => { subscribe(item.id) })" @artist="registeredUiAction(() => { navigate('/pages/artist/index', { id: item.artistId }) })"/></view><EmptyState v-else :title="tab === 'active' ? '还没有进行中的预约' : '还没有历史预约'" description="先看作品，微信聊好再回来预约。" action="去看作品" @action="registeredUiAction(discover, $event)"/></template></view>
</template>

<style scoped lang="scss">

.page { padding-bottom: calc(64rpx + var(--makeup-safe-bottom)); }
.portal-intro { margin: 24rpx 0; padding: 0; border: 0; border-radius: 0; background: transparent; font-size: 15px; color: var(--makeup-secondary); }

</style>

<script setup lang="ts">
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'
import { requestLogin } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, ref } from 'vue'
import { type LegalConsentReceipt, BookingStatus, ReviewStatus, UserRole } from '@makeup-tool/contracts'
import LegalConsentDialog from '@/components/LegalConsentDialog.vue'
import { onHide } from '@dcloudio/uni-app'
import BookingCard from '@/components/BookingCard.vue'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import { isGender, bookingCalendarDate, bookingOverlaps } from '@makeup-tool/validation'
import { serviceGenderScopeLabel } from '@/utils/genderPresentation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import PortalEntry from '@/components/PortalEntry.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'
const store = useMakeupToolStore()
const browser = ref(false)
// #ifdef H5
browser.value = true
// #endif
const confirmAction = useConfirmedAction(store)
const loading = ref(false)
const loggingIn = ref(false)
const busyId = ref('')
const legalBookingId = ref('')
useAccountDraftReset(() => store.account, () =>
{
  legalBookingId.value = ''
  busyId.value = ''
})
onHide(() => { legalBookingId.value = '' })
const profileNotice = ref<InstanceType<typeof GenderProfileNotice>>()
const showManagement = ref(false)
const showNotifications = ref(false)
const error = ref('')
const clock = ref(Date.now())
const todayDate = computed(() => bookingCalendarDate(new Date(clock.value).toISOString()))
const today = computed(() => store.bookings.filter((item) => item.status === BookingStatus.CONFIRMED && bookingCalendarDate(item.startAt) === todayDate.value).sort((a, b) => a.startAt.localeCompare(b.startAt)))
const scheduleConflicts = computed(() =>
{
  const active = store.bookings.filter((item) => [BookingStatus.REQUESTED, BookingStatus.CONFIRMED].includes(item.status) && Date.parse(item.endAt) > clock.value)
  const conflicted = new Set<string>()
  for (let left = 0; left < active.length; left++)
  {
    for (let right = left + 1; right < active.length; right++)
    {
      const first = active[left]
      const second = active[right]
      if (!first || !second) continue
      if (first.artistId === second.artistId && bookingOverlaps(first, second))
      {
        conflicted.add(first.id)
        conflicted.add(second.id)
      }
    }
  }
  return conflicted.size
})
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const pending = computed(() => store.bookings.filter((item) => item.status === BookingStatus.REQUESTED).sort((a, b) => a.startAt.localeCompare(b.startAt)))
const upcoming = computed(() => store.bookings.filter((item) => item.status === BookingStatus.CONFIRMED && new Date(item.startAt).getTime() > clock.value && bookingCalendarDate(item.startAt) !== todayDate.value).sort((a, b) => a.startAt.localeCompare(b.startAt)))
const statusText = { [ReviewStatus.DRAFT]: '资料草稿', [ReviewStatus.PENDING]: '资料审核中', [ReviewStatus.APPROVED]: '资料已公开', [ReviewStatus.REJECTED]: '资料需修改', [ReviewStatus.HIDDEN]: '资料已隐藏', [ReviewStatus.DISABLED]: '账号已停用' }
const load = usePrivatePageLoad({
  readyKey: () => allowed.value && store.identityVerified ? `${store.account?.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('artist'),
  load: loadData,
  refreshMs: 30_000,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  clock.value = Date.now()
  if (!silent) loading.value = true
  error.value = ''
  try {
    await waitForPrivateLoads([store.loadBookings('artist'), store.loadNotifications(), store.loadReminderSettings()])
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '部分工作区信息未加载'
  } finally {
    if (!silent) loading.value = false
  }
}
function login() { requestLogin({ intent: 'artist', returnTo: '/pages/workspace/index' }) }
async function update(id: string, status: BookingStatus) {
  if (busyId.value) return
  if (status === BookingStatus.CONFIRMED && !isGender(store.account?.personalProfile?.gender)) { error.value = '接受新预约前，请先填写本人性别。'; profileNotice.value?.open(); return }
  if (status === BookingStatus.CONFIRMED && !store.currentPublisher?.serviceGenderScope) { error.value = '接受新预约前，请先在化妆师主页选择接约范围。'; return }
  if (status === BookingStatus.CONFIRMED)
  {
    legalBookingId.value = id
    return
  }
  const needsReason = [BookingStatus.DECLINED, BookingStatus.CANCELLED].includes(status)
  await confirmAction(
    () => needsReason
      ? uni.showModal({ title: status === BookingStatus.DECLINED ? '暂不接受这次预约' : '取消预约', editable: true, placeholderText: '填写原因，方便消费者另作安排', confirmText: '确认处理' })
      : uni.showModal({ title: '确认服务已完成？', content: '请在完成实际服务后标记，记录会保留在历史预约。' }),
    async (result) => {
      if (!result.confirm) return
      const reason = String(result.content || '').trim()
      if (needsReason && reason.length < 2) { uni.showToast({ title: '请填写处理原因', icon: 'none' }); return }
      busyId.value = id
      try { await store.updateBooking(id, status, reason) }
      finally { busyId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '处理失败' },
  )
}
async function subscribe(id: string) { try { await store.requestBookingReminder(id); uni.showToast({ title: '提醒授权已记录', icon: 'none' }) } catch (cause) { error.value = cause instanceof Error ? cause.message : '暂时无法设置提醒' } }
async function markRead(id: string) { try { await store.readNotification(id) } catch (cause) { error.value = cause instanceof Error ? cause.message : '标记失败' } }
function cancelLegalConsent()
{
  legalBookingId.value = ''
}
async function acceptBookingConsent(receipt: LegalConsentReceipt)
{
  const id = legalBookingId.value
  legalBookingId.value = ''
  if (!id || busyId.value) return
  const isCurrent = captureAccountDraftSession(store)
  busyId.value = id
  error.value = ''
  try
  {
    await store.updateBooking(id, BookingStatus.CONFIRMED, '', receipt.id)
  }
  catch (cause)
  {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '预约未接受，请重试。'
  }
  finally
  {
    if (isCurrent()) busyId.value = ''
  }
}
</script>
<template>
  <view class="page workspace-page"><MakeupToolHeader back title="化妆师工作台"/><PageIntro kicker="ARTIST WORKSPACE" title="安排好每一次" icon="brush" /><PortalEntry active="artist"/>
    <view v-if="!allowed" class="workspace-gate surface"><XiamiIcon name="brush" :size="28"/><text>专注每一次妆造服务</text><text>作品、预约与档期，集中管理。</text><text v-if="error" class="form-error">{{ error }}</text><MakeupToolButton :loading="loggingIn" loading-label="正在打开化妆师登录" @tap="login">登录化妆师端</MakeupToolButton></view>
    <template v-else>
      <text v-if="runtimeConfig.isDemo" class="demo-badge">本机演示</text>
      <view v-if="!store.identityVerified" class="binding-alert surface"><view><text>验证本人账户后启用预约与发布</text><text>完成本人账户关联。</text></view><button @tap="navigate('/pages/account/phone', { intent: 'artist' })">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view>
      <GenderProfileNotice ref="profileNotice" purpose="publisher" @saved="registeredUiAction(() => { error = '' })" /><view v-if="store.currentPublisher" class="publisher-scope"><view><text>接约范围：{{ serviceGenderScopeLabel(store.currentPublisher) }}</text><text v-if="!store.currentPublisher.serviceGenderScope">存量资料需主动选择后才能接受新预约。</text></view><button @tap="registeredUiAction(() => { navigate('/pages/publisher/apply') })">调整范围 <XiamiIcon name="chevron-right" :size="16" /></button></view>
      <view class="workspace-metrics"><view><text>{{ pending.length }}</text><text>待接受</text></view><view><text>{{ today.length }}</text><text>今日安排</text></view><button @tap="registeredUiAction(() => { navigate('/pages/workspace/calendar') })"><XiamiIcon name="calendar" :size="22"/><text>档期日历</text></button></view>
      <view v-if="error" class="form-error"><text>{{ error }}</text><button @tap="registeredUiAction(() => { load() })">重新加载</button></view>
      <view v-if="scheduleConflicts" class="schedule-conflict" role="alert"><text>有 {{ scheduleConflicts }} 个预约时段重叠，接受前请核对并与消费者协调。</text><button @tap="registeredUiAction(() => { navigate('/pages/workspace/calendar') })">查看档期 <XiamiIcon name="arrow-right" :size="16" /></button></view>
      <view class="section-heading"><text class="section-heading__title">需要你确认</text><text class="muted">{{ pending.length }} 个预约</text></view>
      <BrandLoading v-if="loading" label="正在准备预约安排" /><view v-else-if="pending.length" class="stack"><BookingCard v-for="item in pending" :key="item.id" :booking="item" mode="artist" :busy="busyId === item.id" @update="registeredUiAction(() => { update(item.id, $event) })" @remind="registeredUiAction(() => { subscribe(item.id) })" @archive="registeredUiAction(() => { navigate('/pages/workspace/clients', { bookingId: item.id }) })"/></view><EmptyState v-else title="暂时没有待处理预约" description="新申请需在 24 小时内或开始前处理。"/>
      <view class="section-heading"><text class="section-heading__title">今日安排</text><text class="muted">{{ todayDate }} · {{ today.length }} 个</text></view><view v-if="today.length" class="stack"><BookingCard v-for="item in today" :key="item.id" :booking="item" mode="artist" :busy="busyId === item.id" @update="registeredUiAction(() => { update(item.id, $event) })" @remind="registeredUiAction(() => { subscribe(item.id) })" @archive="registeredUiAction(() => { navigate('/pages/workspace/clients', { bookingId: item.id }) })"/></view><view v-else class="quiet-empty">今天暂无已确认安排，可先处理新申请或维护档期。</view>
      <view class="section-heading"><text class="section-heading__title">接下来的安排</text><button class="section-heading__more" @tap="registeredUiAction(() => { navigate('/pages/workspace/calendar') })">全部档期 <XiamiIcon name="arrow-right" :size="16"/></button></view><view v-if="upcoming.length" class="stack"><BookingCard v-for="item in upcoming.slice(0, 3)" :key="item.id" :booking="item" mode="artist" :busy="busyId === item.id" @update="registeredUiAction(() => { update(item.id, $event) })" @remind="registeredUiAction(() => { subscribe(item.id) })" @archive="registeredUiAction(() => { navigate('/pages/workspace/clients', { bookingId: item.id }) })"/></view><view v-else class="quiet-empty">暂无即将开始的已确认预约</view>
      <button class="workspace-panel-toggle" @tap="registeredUiAction(() => { showManagement = !showManagement })"><view><text>主页与客户</text><text>{{ store.currentPublisher ? statusText[store.currentPublisher.status] : '入驻资料待填写' }} · {{ store.publisherWorks.filter((work) => work.status === ReviewStatus.APPROVED).length }} 个公开作品</text></view><XiamiIcon :name="showManagement ? 'close' : 'chevron-down'" :size="18"/></button>
      <view v-if="showManagement" class="workspace-links"><button @tap="registeredUiAction(() => { navigate('/pages/publisher/apply') })"><XiamiIcon name="user" :size="20"/><view><text>化妆师主页</text><text>资料与服务</text></view><XiamiIcon name="chevron-right" :size="16"/></button><button @tap="registeredUiAction(() => { navigate('/pages/publisher/editor') })"><XiamiIcon name="image" :size="20"/><view><text>作品管理</text><text>发布与审核</text></view><XiamiIcon name="chevron-right" :size="16"/></button><button @tap="registeredUiAction(() => { navigate('/pages/workspace/clients') })"><XiamiIcon name="shield" :size="20"/><view><text>私有客户档案</text><text>授权偏好与妆前准备</text></view><XiamiIcon name="chevron-right" :size="16"/></button></view>
      <button class="workspace-panel-toggle" @tap="registeredUiAction(() => { showNotifications = !showNotifications })"><view><text>通知与提醒</text><text>{{ store.notifications.filter((item) => !item.readAt).length }} 条未读 · {{ browser ? '应用内通知与日历' : store.reminderSettings.enabled ? '微信提醒已配置' : '微信提醒待配置' }}</text></view><XiamiIcon :name="showNotifications ? 'close' : 'chevron-down'" :size="18"/></button>
      <template v-if="showNotifications"><view class="reminder-card"><text>{{ browser ? '网页端可查看应用内通知，并将已确认预约加入设备日历。微信订阅消息需要在小程序中授权。' : '在已确认预约卡上点击“授权微信提醒”，为本次预约主动授权。微信送达以实际结果为准。' }}</text><text v-if="runtimeConfig.isDemo" class="field-help">演示通知只保存在本机，日历提醒需在设备中确认导入。</text></view><view class="stack"><button v-for="item in store.notifications.slice(0, 8)" :key="item.id" class="notification-card surface" :class="{ read: item.readAt }" @tap="registeredUiAction(() => { markRead(item.id) })"><view><text>{{ item.title }}</text><text>{{ item.readAt ? '已读' : '标为已读' }}</text></view><text>{{ item.body }}</text></button></view><view v-if="!store.notifications.length" class="quiet-empty">暂时没有工作动态</view></template>
    </template>
    <LegalConsentDialog v-if="legalBookingId" scene="BOOKING_SERVICE" cancel-label="暂不接受，返回预约" @accept="registeredUiAction(acceptBookingConsent, $event)" @cancel="cancelLegalConsent" />
  </view>
</template>
<style scoped lang="scss">
.schedule-conflict { margin-top: 20rpx; padding: 20rpx; border-left: 3rpx solid var(--makeup-error); background: var(--makeup-soft); color: var(--makeup-error); font-size: 14px; line-height: 1.65; }
.schedule-conflict > button { min-height: 44px; margin: 8rpx 0 0; padding: 8rpx 0; display: flex; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-primary); font-size: 14px; }

.publisher-scope { display: flex; align-items: center; gap: 16rpx; margin: 16rpx 0; padding: 18rpx 0; color: var(--makeup-primary); font-size: 13px; }
.publisher-scope > view { display: flex; flex-direction: column; gap: 6rpx; flex: 1; min-width: 0; }
.publisher-scope > view > text:last-child:not(:first-child) { color: var(--makeup-secondary); }
.publisher-scope > button { display: flex; align-items: center; gap: 6rpx; min-height: 44px; margin: 0; padding: 0; background: transparent; color: var(--makeup-primary); font-size: 13px; }

.workspace-head { display: flex; justify-content: space-between; align-items: center; gap: 16rpx; padding: 28rpx 0 22rpx; }
.workspace-head > view > text { display: block; }
.workspace-head > view > text:last-child { font-size: 19px; font-weight: 700; margin-top: 10rpx; }
.workspace-kicker { color: var(--makeup-primary); font-size: 12px; letter-spacing: 3rpx; }
.workspace-gate { margin-top: 24rpx; padding: 32rpx 28rpx; display: flex; flex-direction: column; gap: 20rpx; }
.workspace-gate > text:nth-child(2) { font-size: 17px; font-weight: 700; }
.workspace-gate > text:nth-child(3) { color: var(--makeup-secondary); font-size: 15px; }
.workspace-metrics { padding: 24rpx 0; display: grid; grid-template-columns: 1fr 1fr 1.25fr; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); }
.workspace-metrics > view { display: flex; flex-direction: column; gap: 4rpx; }
.workspace-metrics > view > text:first-child { font-size: 24px; font-weight: 700; }
.workspace-metrics > view > text:last-child { color: var(--makeup-secondary); font-size: 15px; }
.workspace-metrics > button { min-height: 88rpx; margin: 0; padding: 14rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8rpx; border-left: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-primary); font-size: 15px; }
.quiet-empty { padding: 24rpx 0; color: var(--makeup-secondary); font-size: 15px; }
.workspace-panel-toggle { width: 100%; min-height: 112rpx; margin: 26rpx 0 0; padding: 22rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; background: transparent; border-top: 1rpx solid var(--makeup-border); border-radius: 0; color: var(--makeup-text); text-align: left; }
.workspace-panel-toggle > view { display: flex; flex-direction: column; gap: 8rpx; }
.workspace-panel-toggle > view > text:first-child { font-size: 15px; font-weight: 700; }
.workspace-panel-toggle > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.workspace-links { padding: 0 20rpx; background: var(--makeup-card); border-radius: 12rpx; }
.workspace-links button { width: 100%; min-height: 116rpx; margin: 0; padding: 22rpx 0; display: flex; align-items: center; gap: 18rpx; border-bottom: 1rpx solid var(--makeup-border); background: transparent; color: var(--makeup-text); text-align: left; }
.workspace-links button:last-child { border-bottom: 0; }
.workspace-links button > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.workspace-links button > view > text:first-child { font-size: 15px; font-weight: 700; }
.workspace-links button > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.reminder-card { padding: 10rpx 0 24rpx; font-size: 15px; color: var(--makeup-secondary); }
.reminder-card > text { display: block; }
.notification-card { width: 100%; margin: 0; padding: 24rpx; display: flex; flex-direction: column; gap: 10rpx; text-align: left; color: var(--makeup-text); }
.notification-card > view { display: flex; justify-content: space-between; gap: 12rpx; }
.notification-card > view > text:first-child { flex: 1; font-size: 15px; font-weight: 700; }
.notification-card > view > text:last-child { color: var(--makeup-primary); font-size: 13px; }
.notification-card > text { color: var(--makeup-secondary); font-size: 15px; }
.notification-card.read { opacity: .8; }
</style>

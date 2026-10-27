<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref } from 'vue'
import { type LegalConsentReceipt, BookingStatus, UserRole } from '@makeup-tool/contracts'
import LegalConsentDialog from '@/components/LegalConsentDialog.vue'
import { onHide } from '@dcloudio/uni-app'
import BookingCard from '@/components/BookingCard.vue'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import { isGender } from '@makeup-tool/validation'
import { serviceGenderScopeLabel } from '@/utils/genderPresentation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import MonthCalendar from '@/components/MonthCalendar.vue'
import { bookingTime, localDate, toInstant, timeOptions } from '@/components/bookingPresentation'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'
const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const day = ref(localDate(new Date()))
const loading = ref(false)
const busyId = ref('')
const legalBookingId = ref('')
useAccountDraftReset(() => store.account, () => { legalBookingId.value = ''; busyId.value = '' })
onHide(() => { legalBookingId.value = '' })
const profileNotice = ref<InstanceType<typeof GenderProfileNotice>>()
const saving = ref(false)
const deletingBlockId = ref('')
const showBlock = ref(false)
const showCalendarRules = ref(false)
const error = ref('')
const tab = ref<'day' | 'history'>('day')
const blockForm = reactive({ startTime: '09:00', endTime: '18:00', note: '' })
useAccountDraftReset(() => store.account, () => { Object.assign(blockForm, { startTime: '09:00', endTime: '18:00', note: '' }); showBlock.value = false; error.value = ''; saving.value = false; busyId.value = '' })
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const active = computed(() => store.bookings.filter((item) => [BookingStatus.REQUESTED, BookingStatus.CONFIRMED].includes(item.status)))
const markedDates = computed(() => active.value.map((item) => localDate(item.startAt)))
const blockedDates = computed(() => store.availability.filter((item) => item.publisherUserId === store.account?.id).map((item) => localDate(item.startAt)))
const items = computed(() => (tab.value === 'day' ? active.value.filter((item) => localDate(item.startAt) <= day.value && localDate(new Date(Date.parse(item.endAt) - 1)) >= day.value) : store.bookings.filter((item) => ![BookingStatus.REQUESTED, BookingStatus.CONFIRMED].includes(item.status))).sort((a, b) => a.startAt.localeCompare(b.startAt)))
const blocks = computed(() => store.availability.filter((item) => item.publisherUserId === store.account?.id && !item.id.startsWith('occupied-') && !item.id.startsWith('booking-') && localDate(item.startAt) <= day.value && localDate(new Date(Date.parse(item.endAt) - 1)) >= day.value))
const near = computed(() => active.value.filter((item) => item.status === BookingStatus.CONFIRMED && new Date(item.startAt).getTime() > Date.now() && new Date(item.startAt).getTime() - Date.now() <= 48 * 60 * 60 * 1000))
const load = usePrivatePageLoad({
  readyKey: () => allowed.value && store.account?.phoneBound ? `${store.account.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('artist'),
  load: loadData,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    await waitForPrivateLoads([store.loadBookings('artist'), store.loadAvailability()])
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '日历加载失败'
  } finally {
    if (!silent) loading.value = false
  }
}
async function saveBlock() { if (saving.value) return; if (!store.account?.phoneBound) { navigate('/pages/account/phone', { intent: 'artist' }); return }; if (blockForm.endTime <= blockForm.startTime) { error.value = '休息时段结束时间应晚于开始时间。'; return }; const isCurrent = captureAccountDraftSession(store); saving.value = true; error.value = ''; try { await store.saveAvailability({ startAt: toInstant(day.value, blockForm.startTime), endAt: toInstant(day.value, blockForm.endTime), note: blockForm.note.trim() }); if (!isCurrent()) return; showBlock.value = false; blockForm.note = ''; uni.showToast({ title: '休息时段已保存', icon: 'success' }) } catch (cause) { if (isCurrent()) error.value = cause instanceof Error ? cause.message : '保存失败' } finally { if (isCurrent()) saving.value = false } }
async function removeBlock(id: string) {
  await confirmAction(
    () => uni.showModal({ title: '移除休息时段？', content: '移除后，这段时间可以再次收到预约申请。' }),
    async (result) => {
      if (!result.confirm) return
      deletingBlockId.value = id
      try { await store.deleteAvailability(id) }
      finally { deletingBlockId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '移除失败' },
  )
}
async function subscribe(id: string) { try { await store.requestBookingReminder(id); uni.showToast({ title: '提醒授权已记录', icon: 'none' }) } catch (cause) { error.value = cause instanceof Error ? cause.message : '暂时无法设置提醒' } }
async function update(id: string, status: BookingStatus) {
  if (busyId.value) return
  if (status === BookingStatus.CONFIRMED && !isGender(store.account?.personalProfile?.gender)) { error.value = '接受新预约前，请先填写本人性别。'; profileNotice.value?.open(); return }
  if (status === BookingStatus.CONFIRMED && !store.currentPublisher?.serviceGenderScope) { error.value = '接受新预约前，请先在化妆师主页选择接约范围。'; return }
  if (status === BookingStatus.CONFIRMED)
  {
    legalBookingId.value = id
    return
  }
  const needsReason = [BookingStatus.CANCELLED, BookingStatus.DECLINED].includes(status)
  await confirmAction(
    () => uni.showModal({ title: status === BookingStatus.COMPLETED ? '标记服务已完成？' : '处理预约', content: needsReason ? undefined : '请确认已经与消费者通过微信沟通。', editable: needsReason, placeholderText: '请填写处理原因' }),
    async (result) => {
      if (!result.confirm) return
      const reason = String(result.content || '').trim()
      if (needsReason && reason.length < 2) { error.value = '请填写处理原因。'; return }
      busyId.value = id
      try { await store.updateBooking(id, status, reason) }
      finally { busyId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '处理失败' },
  )
}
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
  <view class="page"><MakeupToolHeader back title="档期日历"/><PageIntro kicker="YOUR CALENDAR" title="我的档期" icon="calendar" /><EmptyState v-if="!allowed" title="请进入化妆师端" description="档期只对本人可见，先使用关联微信账户登录。" action="去工作台" @action="registeredUiAction(() => { navigate('/pages/workspace/index') })"/><template v-else><view v-if="!store.account?.phoneBound" class="binding-alert surface"><view><text>先完成手机号绑定</text><text>绑定后使用化妆师私有工作区。</text></view><button @tap="navigate('/pages/account/phone', { intent: 'artist' })">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view><GenderProfileNotice ref="profileNotice" purpose="publisher" @saved="registeredUiAction(() => { error = '' })" /><view v-if="store.currentPublisher" class="publisher-scope"><view><text>接约范围：{{ serviceGenderScopeLabel(store.currentPublisher) }}</text><text v-if="!store.currentPublisher.serviceGenderScope">存量资料需主动选择后才能接受新预约。</text></view><button @tap="registeredUiAction(() => { navigate('/pages/publisher/apply') })">调整范围 <XiamiIcon name="chevron-right" :size="16" /></button></view><view class="calendar-overview"><view><text>预约与休息</text><text>{{ active.length }} 个有效预约 · 北京时间</text></view><button aria-label="预约与休息规则" :aria-expanded="showCalendarRules" @tap="registeredUiAction(() => { showCalendarRules = !showCalendarRules })"><XiamiIcon name="help" :size="22"/></button></view><view v-if="showCalendarRules" class="notice">预约申请与已确认安排都会占用对应时段，待接受申请需要及时处理。休息备注仅你可见，公开日历只显示占用时段。时间按北京时间展示。</view><view v-if="near.length" class="near-reminder surface"><text>未来 48 小时有 {{ near.length }} 次已确认预约</text><text>提前核对方案、工具与地点。</text></view><MonthCalendar v-model="day" :marked-dates="markedDates" :blocked-dates="blockedDates"/><view class="calendar-heading"><text>{{ day }}</text><button @tap="registeredUiAction(() => { showBlock = !showBlock })">{{ showBlock ? '收起设置' : '设置休息时段' }}</button></view><view v-if="showBlock" class="block-editor surface"><text class="form-title">不接预约的时间</text><view class="form-columns"><view><text class="field-label">开始时间</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="timeOptions" :value="timeOptions.indexOf(blockForm.startTime)" @change="registeredUiAction(() => { blockForm.startTime = timeOptions[Number($event.detail.value)] || '09:00' })"><view class="input picker-value">{{ blockForm.startTime }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view><view><text class="field-label">结束时间</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="timeOptions" :value="timeOptions.indexOf(blockForm.endTime)" @change="registeredUiAction(() => { blockForm.endTime = timeOptions[Number($event.detail.value)] || '18:00' })"><view class="input picker-value">{{ blockForm.endTime }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view><text class="field-label">私有备注</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="blockForm.note" aria-label="休息时段私有备注" class="input" maxlength="120" placeholder="例如：个人休息 / 已有线下安排"/></RegisteredInputGuard><text class="field-help">消费者只会看到不可预约时段，不会看到备注。</text><MakeupToolButton :loading="saving" loading-label="正在保存休息时段" @tap="registeredUiAction(saveBlock, $event)">保存休息时段</MakeupToolButton></view><view v-if="error" class="form-error"><text>{{ error }}</text><button @tap="registeredUiAction(() => { load() })">重新加载</button></view><view v-if="blocks.length" class="stack"><view v-for="item in blocks" :key="item.id" class="availability-card surface"><view><text>{{ bookingTime(item.startAt, item.endAt) }}</text><text>{{ item.note || '不接预约' }}</text></view><BrandLoading v-if="deletingBlockId === item.id" variant="inline" label="正在移除休息时段" /><button :disabled="isRegistered() && Boolean(deletingBlockId)" @tap="registeredUiAction(() => { removeBlock(item.id) })">移除</button></view></view><view class="segment-tabs"><button :class="{ active: tab === 'day' }" @tap="registeredUiAction(() => { tab = 'day' })">当天预约</button><button :class="{ active: tab === 'history' }" @tap="registeredUiAction(() => { tab = 'history' })">历史记录</button></view><BrandLoading v-if="loading" label="正在准备日历" /><view v-else-if="items.length" class="stack"><BookingCard v-for="item in items" :key="item.id" :booking="item" mode="artist" :busy="busyId === item.id" @update="registeredUiAction(() => { update(item.id, $event) })" @remind="registeredUiAction(() => { subscribe(item.id) })" @archive="registeredUiAction(() => { navigate('/pages/workspace/clients', { bookingId: item.id }) })"/></view><EmptyState v-else :title="tab === 'day' ? '这一天暂时没有预约' : '暂无历史预约'" description="收到的申请与已确认安排会显示在这里。"/><LegalConsentDialog v-if="legalBookingId" scene="BOOKING_SERVICE" cancel-label="暂不接受，返回预约" @accept="registeredUiAction(acceptBookingConsent, $event)" @cancel="cancelLegalConsent" /></template></view>
</template>
<style scoped lang="scss">
.publisher-scope { display: flex; align-items: center; gap: 16rpx; margin: 16rpx 0; padding: 18rpx 0; color: var(--makeup-primary); font-size: 13px; }
.publisher-scope > view { display: flex; flex-direction: column; gap: 6rpx; flex: 1; min-width: 0; }
.publisher-scope > view > text:last-child:not(:first-child) { color: var(--makeup-secondary); }
.publisher-scope > button { display: flex; align-items: center; gap: 6rpx; min-height: 44px; margin: 0; padding: 0; background: transparent; color: var(--makeup-primary); font-size: 13px; }

.near-reminder { padding: 20rpx 24rpx; margin: 20rpx 0; background: var(--makeup-soft); }
.near-reminder text { display: block; font-size: 12px; }
.near-reminder text:first-child { font-size: 13px; font-weight: 700; }
.calendar-heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 20rpx 0; }
.calendar-heading > text { font-size: 13px; font-weight: 700; }
.calendar-heading button { min-height: 76rpx; margin: 0; padding: 12rpx 16rpx; border-radius: 18rpx; background: var(--makeup-sky-soft); color: var(--makeup-sage-deep); font-size: 12px; }
.block-editor { padding: 24rpx; margin-bottom: 20rpx; }
.availability-card { display: flex; align-items: center; gap: 16rpx; padding: 22rpx; border-left: 6rpx solid var(--makeup-coral); }
.availability-card > view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.availability-card > view > text:first-child { font-size: 13px; font-weight: 700; }
.availability-card > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.availability-card button { min-height: 72rpx; margin: 0; padding: 12rpx; background: transparent; color: var(--makeup-error); font-size: 12px; }

.calendar-overview { display: flex; align-items: center; gap: 16rpx; padding: 22rpx 0; }
.calendar-overview > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10rpx; }
.calendar-overview > view > text:first-child { font-size: 18px; font-weight: 700; }
.calendar-overview > view > text:last-child { font-size: 15px; color: var(--makeup-secondary); }
.calendar-overview > button { min-width: 88rpx; min-height: 88rpx; margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; }
.near-reminder { padding: 18rpx 0 18rpx 20rpx; margin: 0 0 20rpx; border: 0; border-left: 3rpx solid var(--makeup-primary); border-radius: 0; background: transparent; }
.near-reminder text { font-size: 15px; }
.near-reminder text:first-child { font-size: 15px; }
.calendar-heading { margin: 24rpx 0; }
.calendar-heading > text { font-size: 15px; }
.calendar-heading button { min-height: 88rpx; padding: 12rpx 16rpx; border-radius: 10rpx; color: var(--makeup-primary); font-size: 15px; }
.block-editor { padding: 24rpx; border-radius: 12rpx; }
.availability-card { padding: 22rpx 20rpx; border-left-width: 3rpx; }
.availability-card > view > text:first-child { font-size: 15px; }
.availability-card > view > text:last-child { font-size: 13px; }
.availability-card button { min-height: 88rpx; font-size: 13px; }
.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }

.availability-card { flex-wrap: wrap; }
.availability-card > .brand-loading { flex-basis: 100%; order: 1; }
</style>

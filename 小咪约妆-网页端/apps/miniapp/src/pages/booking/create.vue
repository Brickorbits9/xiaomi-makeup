<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref, watch } from 'vue'
import { onHide, onLoad, onShow } from '@dcloudio/uni-app'
import type { Booking, LegalConsentReceipt } from '@makeup-tool/contracts'
import ConfirmedDemand from '@/components/ConfirmedDemand.vue'
import ServiceFeeBreakdown from '@/components/ServiceFeeBreakdown.vue'
import { readConfirmedDemand, type ConfirmedDemandHandoff } from '@/utils/demandHandoff'
import { isGender, getGenderBookingError, createServiceFeeEstimate, bookingTimeLabel } from '@makeup-tool/validation'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import { serviceGenderScopeLabel, genderMatchExplanation } from '@/utils/genderPresentation'
import BookingFlow from '@/components/BookingFlow.vue'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import ConsentCheckbox from '@/components/ConsentCheckbox.vue'
import LegalConsentDialog from '@/components/LegalConsentDialog.vue'
import MonthCalendar from '@/components/MonthCalendar.vue'
import { bookingTime, localDate, toInstant, timeOptions } from '@/components/bookingPresentation'
import { assertActiveLegalConsent, runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'

const store = useMakeupToolStore()
const artistId = ref('')
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
const saved = ref<Booking>()
const handoff = ref<ConfirmedDemandHandoff>()
const handoffNotice = ref('')
const showNotes = ref(false)
const showRules = ref(false)
const legalOpen = ref(false)
const consentReceipt = ref<LegalConsentReceipt>()
const profileNotice = ref<InstanceType<typeof GenderProfileNotice>>()
const artist = computed(() => store.getPublicArtist(artistId.value))
const genderError = computed(() => store.registered && artist.value ? getGenderBookingError(store.account?.personalProfile?.gender, artist.value.gender, artist.value.serviceGenderScope) : undefined)
const minimumDate = localDate(new Date())
const maximumDate = localDate(new Date(Date.now() + 180 * 24 * 60 * 60 * 1000))
const emptyForm = () => ({ serviceId: artist.value?.services[0]?.id || '', consumerName: '', date: localDate(new Date(Date.now() + 24 * 60 * 60 * 1000)), startTime: '10:00', endTime: '11:00', people: 1, location: '', notes: '', contactConfirmed: false, archiveConsent: false })
const form = reactive(emptyForm())
useAccountDraftReset(() => store.account, () => { const serviceId = form.serviceId; Object.assign(form, emptyForm(), { serviceId }); saved.value = undefined; handoff.value = undefined; handoffNotice.value = ''; showNotes.value = false; showRules.value = false; error.value = ''; submitting.value = false; legalOpen.value = false; consentReceipt.value = undefined })
watch(form, () =>
{
  if (!submitting.value) consentReceipt.value = undefined
}, { deep: true, flush: 'sync' })
onHide(() =>
{
  legalOpen.value = false
  consentReceipt.value = undefined
})
const service = computed(() => artist.value?.services.find((item) => item.id === form.serviceId))
const bookingDemand = computed(() => handoff.value ? { ...handoff.value.demand, date: form.date, people: Number(form.people), notes: form.notes.trim() } : undefined)
const feeEstimate = computed(() => service.value ? createServiceFeeEstimate(service.value, Number(form.people)) : null)
const bookedDates = computed(() => store.availability.filter((item) => item.artistId === artistId.value && (item.note === '已预约' || item.id.startsWith('occupied-') || item.id.startsWith('booking'))).map((item) => localDate(item.startAt)))
const blockedDates = computed(() => store.availability.filter((item) => item.artistId === artistId.value && item.note !== '已预约' && !item.id.startsWith('occupied-') && !item.id.startsWith('booking')).map((item) => localDate(item.startAt)))
const selectedBlocks = computed(() => store.availability.filter((item) => item.artistId === artistId.value && (localDate(item.startAt) <= form.date && localDate(new Date(Date.parse(item.endAt) - 1)) >= form.date)))
onLoad((query) =>
{
  artistId.value = String(query?.artistId || '')
  const demandToken = String(query?.demandToken || '')
  handoff.value = readConfirmedDemand(demandToken, { id: store.account?.id || '', role: store.account?.role || '', generation: store.getSessionGeneration() }, artistId.value)
  const selectedId = String(query?.serviceId || handoff.value?.selection.serviceId || '')
  form.serviceId = artist.value?.services.some((item) => item.id === selectedId) ? selectedId : artist.value?.services[0]?.id || ''
  if (!handoff.value)
  {
    if (demandToken) handoffNotice.value = '本次需求已失效，请重新匹配或手动确认预约内容。'
    return
  }
  const { demand, selection } = handoff.value
  if (demand.date) form.date = demand.date
  form.people = selection.people || demand.people
  form.notes = demand.notes
  showNotes.value = Boolean(form.notes)
  if (selection.serviceId === form.serviceId && selection.startAt && selection.endAt)
  {
    form.startTime = bookingTimeLabel(selection.startAt)
    form.endTime = bookingTimeLabel(selection.endAt)
    handoffNotice.value = `已带入 ${form.people} 人的时间草案，需与化妆师确认后提交；原需求共 ${demand.people} 人。`
  }
  else
  {
    form.startTime = ''
    form.endTime = ''
    handoffNotice.value = '已带入需求与服务项目，请与化妆师确认具体开始和结束时间。'
  }
})
onShow(() => { void load() })
async function load() { if (!artistId.value) return; loading.value = true; error.value = ''; try { await store.loadAvailability(artistId.value) } catch (cause) { error.value = cause instanceof Error ? cause.message : '档期暂时未加载，请重试' } finally { loading.value = false } }
function selectService(index: number)
{
  const item = artist.value?.services[index]
  if (!item) return
  form.serviceId = item.id
  form.startTime = ''
  form.endTime = ''
  handoffNotice.value = '服务项目已调整，请重新与化妆师确认开始和结束时间。'
}
async function submit() {
  if (submitting.value) return
  if (!store.signedIn || !store.identityVerified) { navigate('/pages/account/phone', { intent: 'consumer' }); return }
  error.value = ''
  if (!isGender(store.account?.personalProfile?.gender)) { error.value = '提交新预约前，请先填写本人性别。'; profileNotice.value?.open(); return }
  if (genderError.value) { error.value = genderError.value; return }
  if (!form.consumerName.trim() || !form.serviceId || !form.location.trim()) { error.value = '请填写称呼、服务项目和约定地点。'; return }
  if (!form.startTime || !form.endTime) { error.value = '请确认并选择本次预约的开始和结束时间。'; return }
  if (form.notes.length > 500) { error.value = '需求与准备备注共超过500字，请精简后提交。'; showNotes.value = true; return }
  if (handoff.value?.demand.finishTime && form.endTime > handoff.value.demand.finishTime) { error.value = `结束时间晚于需求中的最晚完成时间 ${handoff.value.demand.finishTime}，请先与化妆师协调。`; return }
  if (!form.contactConfirmed) { error.value = '请先在微信与化妆师确认服务及时间，再勾选确认。'; return }
  if (form.endTime <= form.startTime) { error.value = '结束时间应晚于开始时间，跨日服务请先与化妆师另行确认。'; return }
  try
  {
    assertActiveLegalConsent(consentReceipt.value?.id || '', 'BOOKING_SERVICE')
  }
  catch
  {
    consentReceipt.value = undefined
    legalOpen.value = true
    return
  }
  const isCurrent = captureAccountDraftSession(store)
  submitting.value = true
  try { const result = await store.createBooking({ artistId: artistId.value, serviceId: form.serviceId, consumerName: form.consumerName.trim(), startAt: toInstant(form.date, form.startTime), endAt: toInstant(form.date, form.endTime), people: Number(form.people), location: form.location.trim(), notes: form.notes.trim(), ...(bookingDemand.value ? { demandSnapshot: bookingDemand.value } : {}), contactConfirmed: form.contactConfirmed, archiveConsent: form.archiveConsent, consentReceiptId: consentReceipt.value!.id }); if (isCurrent()) saved.value = result }
  catch (cause) { if (isCurrent()) error.value = cause instanceof Error ? cause.message : '预约提交失败，填写内容已保留' }
  finally { if (isCurrent()) { submitting.value = false; consentReceipt.value = undefined } }
}
async function acceptBookingConsent(receipt: LegalConsentReceipt)
{
  if (!legalOpen.value || receipt.scene !== 'BOOKING_SERVICE' || !isRegistered()) return
  legalOpen.value = false
  consentReceipt.value = receipt
  await submit()
}
function cancelLegalConsent()
{
  legalOpen.value = false
  consentReceipt.value = undefined
  error.value = '未提交预约，你可以继续修改或返回浏览。'
}
function toHome() { uni.switchTab({ url: '/pages/home/index' }) }
</script>

<template>
  <view class="page booking-create"><MakeupToolHeader back title="回来预约"/><PageIntro kicker="BOOK AN APPOINTMENT" title="确认这次预约" icon="calendar" /><BookingFlow :active="3"/>
    <view v-if="saved" class="receipt surface"><view class="receipt__mark"><XiamiIcon name="check" :size="28"/></view><text class="receipt__title">预约申请已送达</text><text>{{ saved.artistName }} · {{ saved.serviceName }}</text><text>{{ bookingTime(saved.startAt, saved.endAt) }}</text><ServiceFeeBreakdown :estimate="saved.feeEstimate" /><view class="notice">化妆师接受后才算确认。你可以在“我的预约”查看处理进度；当前尚未开通在线收款，费用明细为参考估算。</view><MakeupToolButton @tap="registeredUiAction(() => { navigate('/pages/booking/index') })">查看我的预约</MakeupToolButton></view>
    <EmptyState v-else-if="!artist" title="化妆师暂不可预约" description="请返回公开主页，选择已经通过审核的化妆师。" action="回到首页" @action="toHome"/>
    <template v-else>
      <view class="booking-artist surface"><CloudImage :src="artist.avatar" mode="aspectFill"/><view><text>{{ artist.displayName }}</text><text>{{ artist.areaIds.map(store.areaName).join(' / ') }}</text></view><text v-if="runtimeConfig.isDemo" class="demo-badge">演示预约</text></view>
      <ConfirmedDemand v-if="handoff" :demand="bookingDemand!" :area-name="store.areaName(handoff.demand.areaId)" /><text v-if="handoffNotice" class="handoff-note" role="status">{{ handoffNotice }}</text>
      <GenderProfileNotice ref="profileNotice" purpose="booking" @saved="registeredUiAction(() => { error = '' })" />
      <view class="booking-scope"><text>接约范围：{{ serviceGenderScopeLabel(artist) }}</text><text>{{ genderMatchExplanation(store.account?.personalProfile?.gender, artist) }}</text><text v-if="isGender(store.account?.personalProfile?.gender) && genderError" class="scope-error">{{ genderError }}</text></view>
      <view class="booking-note"><text>微信聊好，再选时间。</text><button @tap="registeredUiAction(() => { showRules = !showRules })">预约规则 <XiamiIcon name="chevron-down" :size="14"/></button></view><view v-if="showRules" class="notice">先确认项目、费用、时间与取消约定。时间按北京时间填写，申请仍需化妆师接受，未接受申请会在 24 小时或开始时间到达时自动关闭。按 15 分钟选择，单次预约不超过 8 小时，仅开放未来 180 天。</view>
      <view v-if="!store.signedIn || !store.identityVerified" class="binding-prompt surface"><text>预约需要登录并验证本人账户</text><MakeupToolButton variant="secondary" @tap="navigate('/pages/account/phone', { intent: 'consumer' })">去登录与绑定</MakeupToolButton></view>
      <view class="booking-section-title"><text>01</text><text>服务与时间</text></view><text class="field-label">服务项目 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="artist.services.map((item) => item.name)" @change="registeredUiAction(() => { selectService(Number($event.detail.value)) })"><view class="input picker-value">{{ service?.name || '请选择服务项目' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard><text class="field-help">{{ service ? (service.referencePrice > 0 ? `参考 ¥${service.referencePrice} / ${service.priceUnit}，以双方确认费用为准` : '费用待双方确认') : '请与化妆师确认项目后选择' }}</text>
      <ServiceFeeBreakdown :estimate="feeEstimate" />
      <text class="field-label">预约日期 *</text><MonthCalendar v-model="form.date" :marked-dates="bookedDates" :blocked-dates="blockedDates" :minimum-date="minimumDate" :maximum-date="maximumDate"/><BrandLoading v-if="loading" variant="inline" label="正在核对档期" /><view v-if="selectedBlocks.length" class="schedule-warning"><text>当天已有不可预约时段，请避开：</text><text v-for="block in selectedBlocks" :key="block.id">{{ bookingTime(block.startAt, block.endAt) }}</text></view>
      <view class="form-columns"><view><text class="field-label">开始时间 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="timeOptions" :value="timeOptions.indexOf(form.startTime)" @change="registeredUiAction(() => { form.startTime = timeOptions[Number($event.detail.value)] || '10:00' })"><view class="input picker-value">{{ form.startTime || '请选择开始时间' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view><view><text class="field-label">结束时间 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="timeOptions" :value="timeOptions.indexOf(form.endTime)" @change="registeredUiAction(() => { form.endTime = timeOptions[Number($event.detail.value)] || '11:00' })"><view class="input picker-value">{{ form.endTime || '请选择结束时间' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view><text class="field-help">北京时间 · 15 分钟间隔 · 最长 8 小时</text><view class="booking-section-title"><text>02</text><text>参与人与地点</text></view>
      <view class="form-columns"><view><text class="field-label">你的称呼 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.consumerName" class="input" aria-label="预约称呼" maxlength="30" placeholder="方便化妆师认出你"/></RegisteredInputGuard></view><view><text class="field-label">服务人数 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="form.people" class="input" aria-label="服务人数" type="number" maxlength="3" placeholder="1"/></RegisteredInputGuard></view></view>
      <text class="field-label">约定地点 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.location" class="input" aria-label="约定地点" maxlength="120" placeholder="填写与化妆师协商的服务地点"/></RegisteredInputGuard><text class="field-help">可优先与对方协商校园内开放、有人流的公共场所，具体以校方场地规则和双方确认结果为准。当前平台不提供官方场地预订；地点与预约备注仅预约双方可见。</text>
      <button class="booking-notes-toggle" @tap="registeredUiAction(() => { showNotes = !showNotes })"><text>准备备注（可选）{{ form.notes ? ' · 已填写' : '' }}</text><XiamiIcon :name="showNotes ? 'close' : 'chevron-down'" :size="16"/></button><view v-if="showNotes"><text class="field-label">妆前准备与需求备注</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.notes" class="textarea" aria-label="预约准备备注" maxlength="500" placeholder="例如服装颜色、期望风格、完成妆造的时间。请避免填写证件、病史等敏感信息。"/></RegisteredInputGuard><text class="field-help">{{ form.notes.length }}/500 字 · 需求已带入，可核对后编辑。</text></view><view class="booking-section-title"><text>03</text><text>沟通与授权确认</text></view>
      <ConsentCheckbox :registration-required="true" v-model="form.contactConfirmed">我已通过微信与化妆师确认服务、时间及费用，理解申请需要对方接受。</ConsentCheckbox>
      <ConsentCheckbox :registration-required="true" v-model="form.archiveConsent">可选：允许这位化妆师基于本次预约建立私有客户档案，用于服务准备和后续预约联络。</ConsentCheckbox>
      <view v-if="error" class="form-error"><text>{{ error }}</text><button v-if="!submitting" @tap="registeredUiAction(load, $event)">重新检查档期</button></view>
      <text class="field-help">提交前会单独展示预约服务协议与风险提示。仅满 18 周岁用户可提交；可拒绝并返回浏览。客户建档授权仍由你自愿选择。</text>
      <MakeupToolButton :loading="submitting" loading-label="正在提交预约" @tap="registeredUiAction(submit, $event)">{{ !store.signedIn || !store.identityVerified ? '登录后提交预约' : '阅读风险与协议，提交预约' }}</MakeupToolButton>
    </template>
    <LegalConsentDialog v-if="legalOpen" scene="BOOKING_SERVICE" @accept="registeredUiAction(acceptBookingConsent, $event)" @cancel="cancelLegalConsent" />
  </view>
</template>

<style scoped lang="scss">
.handoff-note { display: block; margin: 16rpx 0; color: var(--makeup-primary); font-size: 14px; line-height: 1.65; }
.booking-create { padding-bottom: calc(70rpx + var(--makeup-safe-bottom)); }
.booking-artist { display: flex; gap: 18rpx; align-items: center; padding: 22rpx; margin-bottom: 20rpx; }
.booking-artist image { width: 94rpx; height: 94rpx; border-radius: 22rpx; flex: none; }
.booking-artist > view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.booking-artist > view > text:first-child { font-size: 15px; font-weight: 750; }
.booking-artist > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.binding-prompt { margin-top: 20rpx; padding: 24rpx; }
.binding-prompt > text { display: block; margin-bottom: 16rpx; font-size: 13px; font-weight: 700; }
.schedule-warning { margin-top: 16rpx; padding: 18rpx; border-left: 4rpx solid var(--makeup-coral); background: var(--makeup-soft); color: var(--makeup-error); font-size: 12px; }
.schedule-warning text { display: block; }
.receipt { margin-top: 32rpx; padding: 40rpx 28rpx; display: flex; flex-direction: column; gap: 16rpx; text-align: center; }
.receipt__mark { display: block; margin: auto; width: 86rpx; height: 86rpx; border-radius: 50%; background: var(--makeup-soft); color: var(--makeup-sage-deep); font-size: 23px; line-height: 86rpx; }
.receipt__title { font-size: 17px; font-weight: 750; }
.receipt > text:not(.receipt__title):not(.receipt__mark) { color: var(--makeup-secondary); font-size: 13px; }
.receipt .notice { text-align: left; }

.booking-artist { padding: 22rpx 0; margin: 0; border: 0; border-radius: 0; background: transparent; }
.booking-artist image { width: 88rpx; height: 100rpx; border-radius: 8rpx; }
.booking-artist > view > text:last-child { font-size: 15px; }
.booking-scope { display: flex; flex-direction: column; gap: 8rpx; margin: 16rpx 0; font-size: 13px; line-height: 1.6; color: var(--makeup-secondary); }
.booking-scope > text:first-child { color: var(--makeup-primary); font-size: 15px; font-weight: 650; }
.booking-scope > .scope-error { color: var(--makeup-error); }
.booking-note { margin: 10rpx 0 18rpx; padding: 0 0 18rpx; display: flex; align-items: center; gap: 16rpx; border-bottom: 1rpx solid var(--makeup-border); }
.booking-note > text { flex: 1; font-size: 15px; color: var(--makeup-secondary); }
.booking-note > button { min-height: 88rpx; margin: 0; padding: 0; display: flex; align-items: center; gap: 6rpx; background: transparent; color: var(--makeup-primary); font-size: 13px; }
.booking-section-title { display: flex; align-items: center; gap: 18rpx; margin: 30rpx 0 16rpx; }
.booking-section-title > text:first-child { color: var(--makeup-primary); font-size: 12px; }
.booking-section-title > text:last-child { font-size: 16px; font-weight: 700; }
.booking-notes-toggle { width: 100%; min-height: 96rpx; margin: 24rpx 0 0; padding: 12rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; border-top: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-secondary); font-size: 15px; text-align: left; }
.schedule-warning { border-left-width: 3rpx; font-size: 15px; background: var(--makeup-soft); }
.receipt__mark { display: flex; align-items: center; justify-content: center; background: var(--makeup-soft); }
.receipt > text:not(.receipt__title):not(.receipt__mark) { font-size: 15px; }

.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
</style>

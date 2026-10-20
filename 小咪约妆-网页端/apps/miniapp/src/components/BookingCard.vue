<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import ServiceFeeBreakdown from '@/components/ServiceFeeBreakdown.vue'
import ConfirmedDemand from '@/components/ConfirmedDemand.vue'
import { isRegistered } from '@/utils/authAccess'
import { registeredUiAction } from '@/utils/registeredUi'

import { BookingStatus, type Booking } from '@makeup-tool/contracts'
import XiamiIcon from './XiamiIcon.vue'
import { bookingStatusText, bookingTime } from './bookingPresentation'
withDefaults(defineProps<{ booking: Booking; mode?: 'consumer' | 'artist'; busy?: boolean; artistUnavailable?: boolean }>(), { mode: 'consumer', busy: false, artistUnavailable: false })
defineEmits<{ update: [status: BookingStatus]; archive: []; artist: []; remind: [] }>()
// #ifdef H5
import { downloadBookingCalendar } from '@/services/browserCapabilities'
// #endif
</script>
<template>
  <view class="booking-card surface">
    <view class="booking-card__head"><view><text>{{ mode === 'artist' ? booking.consumerName : booking.artistName }}</text><text>{{ booking.serviceName }} · {{ booking.people }} 人</text></view><text class="status" :class="`status--${booking.status.toLowerCase()}`">{{ bookingStatusText[booking.status] }}</text></view>
    <view class="booking-card__fact booking-card__time"><XiamiIcon name="calendar" :size="20" /><text>{{ bookingTime(booking.startAt, booking.endAt) }}</text></view>
    <view class="booking-card__fact"><XiamiIcon name="location" tone="muted" :size="18" /><text>{{ booking.location || '地点待双方确认' }}</text></view><view class="booking-card__fact"><XiamiIcon name="brush" tone="muted" :size="18" /><text>参考 {{ booking.referencePrice > 0 ? `¥${booking.referencePrice} / ${booking.priceUnit}` : '费用待确认' }} · 以微信协商为准</text></view>
    <ConfirmedDemand v-if="booking.demandSnapshot" :demand="booking.demandSnapshot" />
    <ServiceFeeBreakdown :estimate="booking.feeEstimate" :role="mode" compact />
    <text v-if="mode === 'artist' && booking.contactPhone" class="booking-card__detail">联系电话：{{ booking.contactPhone }}</text><text v-if="mode === 'artist' && booking.contactEmail" class="booking-card__detail">联络邮箱：{{ booking.contactEmail }}</text><text v-if="booking.notes && !booking.demandSnapshot" class="booking-card__detail">准备事项：{{ booking.notes }}</text><text v-if="booking.statusReason" class="booking-card__reason">处理说明：{{ booking.statusReason }}</text>
    <text v-if="mode === 'consumer' && artistUnavailable" class="booking-card__reason">该化妆师当前公开主页不可访问，请通过此前联系方式核对履约。预约记录仍保留。</text>
    <BrandLoading v-if="busy" variant="inline" label="正在更新预约" /><view class="booking-card__actions">
      <template v-if="mode === 'artist'"><button v-if="booking.status === BookingStatus.REQUESTED && Date.parse(booking.startAt) > Date.now()" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(() => { $emit('update', BookingStatus.CONFIRMED) })">接受预约</button><button v-if="booking.status === BookingStatus.REQUESTED && Date.parse(booking.startAt) > Date.now()" class="secondary" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(() => { $emit('update', BookingStatus.DECLINED) })">暂不接受</button><button v-if="booking.status === BookingStatus.CONFIRMED && Date.parse(booking.endAt) <= Date.now()" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(() => { $emit('update', BookingStatus.COMPLETED) })">标记已完成</button><button v-if="booking.archiveConsent && (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED)" class="secondary" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(() => { $emit('archive') })">建立客户档案</button></template>
      <button v-else class="secondary" @tap="registeredUiAction(() => { $emit('artist') })">查看化妆师</button>
      <!-- #ifdef H5 -->
      <button v-if="booking.status === BookingStatus.CONFIRMED && Date.parse(booking.startAt) > Date.now()" class="secondary" :disabled="isRegistered() && busy" @tap="registeredUiAction(() => downloadBookingCalendar(booking))">加入日历提醒</button>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <button v-if="booking.status === BookingStatus.CONFIRMED && Date.parse(booking.startAt) > Date.now()" class="secondary" :disabled="isRegistered() && busy" @tap="registeredUiAction(() => { $emit('remind') })">授权微信提醒</button>
      <!-- #endif -->
      <button v-if="(booking.status === BookingStatus.REQUESTED || booking.status === BookingStatus.CONFIRMED) && Date.parse(booking.startAt) > Date.now()" class="cancel" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(() => { $emit('update', BookingStatus.CANCELLED) })">取消预约</button>
    </view>
  </view>
</template>
<style scoped lang="scss">
.booking-card { padding: 26rpx; }
.booking-card__head { display: flex; align-items: flex-start; gap: 12rpx; }
.booking-card__head > view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.booking-card__head > view > text:first-child { font-size: 15px; font-weight: 750; }
.booking-card__head > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.booking-card__head .status { flex: none; font-size: 13px; }
.booking-card__time { display: block; margin-top: 20rpx; font-size: 14px; font-weight: 700; }
.booking-card__detail { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 13px; overflow-wrap: anywhere; }
.booking-card__reason { display: block; margin-top: 16rpx; padding: 16rpx; border-radius: 16rpx; background: var(--makeup-sky-soft); color: var(--makeup-secondary); font-size: 13px; }
.booking-card__actions { margin-top: 22rpx; display: flex; flex-wrap: wrap; gap: 10rpx; }
.booking-card__actions button { min-height: 76rpx; margin: 0; padding: 14rpx 20rpx; border: 2rpx solid var(--makeup-sage-deep); border-radius: 18rpx; background: var(--makeup-sage-deep); color: #fff; font-size: 13px; line-height: 1.3; }
.booking-card__actions .secondary { background: var(--makeup-card); color: var(--makeup-sage-deep); }
.booking-card__actions .cancel { border-color: var(--makeup-border); background: transparent; color: var(--makeup-secondary); }
.booking-card__actions button[disabled] { opacity: .5; }
.booking-card { padding: 28rpx; }
.booking-card__fact { display: flex; align-items: flex-start; gap: 16rpx; margin-top: 16rpx; color: var(--makeup-secondary); font-size: 14px; }
.booking-card__fact > text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.booking-card__fact.booking-card__time { display: flex; margin-top: 24rpx; color: var(--makeup-text); font-size: 15px; font-weight: 600; }
</style>

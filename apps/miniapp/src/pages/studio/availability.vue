<script setup lang="ts">
import { computed, reactive } from 'vue'
import { AvailabilityStatus, UserRole } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { shortDate } from '@/utils/format'

const store = useAphroStore()
const allowed = computed(() => store.activeRole === UserRole.ARTIST)
const form = reactive({ date: '', startAt: '10:00', endAt: '12:30' })
const statusLabel = { [AvailabilityStatus.AVAILABLE]: '可约', [AvailabilityStatus.SOFT_LOCKED]: '软锁定', [AvailabilityStatus.BOOKED]: '订单占用', [AvailabilityStatus.BLOCKED]: '已关闭' }
const grouped = computed(() => {
  const own = store.slots.filter((slot) => slot.artistId === store.managedArtistId).sort((a, b) => `${a.date}${a.startAt}`.localeCompare(`${b.date}${b.startAt}`))
  return [...new Set(own.map((slot) => slot.date))].map((date) => ({ date, slots: own.filter((slot) => slot.date === date) }))
})
function act(run: () => void, message: string) { try { run(); uni.showToast({ title: message, icon: 'none' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '操作失败', icon: 'none' }) } }
</script>
<template>
  <view class="page">
    <AphroHeader back title="档期管理" eyebrow="AVAILABILITY" />
    <template v-if="allowed">
      <view class="create surface"><text class="create__title">新增可约时段</text><view class="create__fields"><picker mode="date" :value="form.date" @change="form.date = String($event.detail.value)"><view class="picker">{{ form.date || '选择日期' }}</view></picker><picker mode="time" :value="form.startAt" @change="form.startAt = String($event.detail.value)"><view class="picker">{{ form.startAt }}</view></picker><text>至</text><picker mode="time" :value="form.endAt" @change="form.endAt = String($event.detail.value)"><view class="picker">{{ form.endAt }}</view></picker></view><AphroButton @tap="act(() => store.addAvailability(form.date, form.startAt, form.endAt), '档期已添加')">开放这个时段</AphroButton></view>
      <view class="legend"><view><view class="legend__available" />可约</view><view><view class="legend__booked" />订单占用</view><view><view class="legend__blocked" />已关闭</view></view>
      <view v-for="group in grouped" :key="group.date" class="day"><text class="day__date">{{ shortDate(group.date) }}</text><view v-for="slot in group.slots" :key="slot.id" class="slot"><view><text>{{ slot.startAt }}–{{ slot.endAt }}</text><text v-if="slot.orderId">关联订单 {{ slot.orderId.slice(-6) }}</text></view><StatusBadge :label="statusLabel[slot.status]" :tone="slot.status === AvailabilityStatus.BOOKED ? 'gold' : slot.status === AvailabilityStatus.BLOCKED ? 'risk' : 'success'" /><button v-if="slot.status !== AvailabilityStatus.BOOKED" @tap="act(() => store.toggleAvailability(slot.id), slot.status === AvailabilityStatus.AVAILABLE ? '档期已关闭' : '档期已重新开放')">{{ slot.status === AvailabilityStatus.AVAILABLE ? '关闭' : '开放' }}</button></view></view>
    </template>
    <EmptyState v-else title="无权管理档期" description="仅认证妆造师可以开放或关闭自己的时段。" />
  </view>
</template>
<style scoped lang="scss">
.create { margin-top: 24rpx; padding: 28rpx; }.create__title { display: block; font-family: "Songti SC", STSong, serif; font-size: 32rpx; }.create__fields { margin: 22rpx 0; display: flex; align-items: center; gap: 10rpx; }.create__fields picker:first-child { flex: 1.5; }.create__fields picker { flex: 1; }.picker { min-height: 78rpx; padding: 0 14rpx; display: flex; align-items: center; justify-content: center; border: 1rpx solid var(--aphro-line); border-radius: 12rpx; background: var(--aphro-ivory); color: var(--aphro-muted); font-size: 21rpx; }.legend { margin: 32rpx 0 10rpx; display: flex; gap: 24rpx; color: var(--aphro-muted); font-size: 19rpx; }.legend > view { display: flex; align-items: center; gap: 7rpx; }.legend > view > view { width: 14rpx; height: 14rpx; border-radius: 50%; }.legend__available { background: var(--aphro-success); }.legend__booked { background: var(--aphro-gold); }.legend__blocked { background: var(--aphro-risk); }
.day { padding-top: 32rpx; }.day__date { display: block; padding-bottom: 14rpx; border-bottom: 1rpx solid var(--aphro-line); font-family: "Songti SC", STSong, serif; font-size: 29rpx; }.slot { min-height: 108rpx; display: flex; align-items: center; gap: 14rpx; border-bottom: 1rpx solid var(--aphro-line); }.slot > view:first-child { flex: 1; }.slot > view:first-child text { display: block; }.slot > view:first-child text:first-child { font-family: serif; font-size: 28rpx; }.slot > view:first-child text:last-child { color: var(--aphro-muted); font-size: 19rpx; }.slot button { min-width: 82rpx; min-height: 72rpx; margin: 0; padding: 0 12rpx; border: 1rpx solid var(--aphro-line); border-radius: 10rpx; background: transparent; color: var(--aphro-muted); font-size: 20rpx; }
</style>

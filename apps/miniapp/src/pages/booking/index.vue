<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import type { BookingRequirement } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAphroStore } from '@/stores/aphro'
import { currency, shortDate } from '@/utils/format'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const artistId = ref('')
const serviceId = ref('')
const selectedSlotId = ref('')
const step = ref(1)
const submitting = ref(false)
const artist = computed(() => store.getArtist(artistId.value))
const service = computed(() => store.getService(serviceId.value))
const slots = computed(() => store.artistSlots(artistId.value))
const dates = computed(() => [...new Set(slots.value.map((slot) => slot.date))])
const selectedDate = ref('')
const dateSlots = computed(() => slots.value.filter((slot) => slot.date === selectedDate.value))
const monthCursor = ref(new Date())
const monthLabel = computed(() => `${monthCursor.value.getFullYear()} 年 ${monthCursor.value.getMonth() + 1} 月`)
const calendarCells = computed(() => {
  const year = monthCursor.value.getFullYear()
  const month = monthCursor.value.getMonth()
  const leading = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: Array<{ key: string; date: string; day: number; available: number; booked: number; past: boolean } | null> = Array.from({ length: leading }, () => null)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  for (let day = 1; day <= days; day += 1) {
    const dateObject = new Date(year, month, day)
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const dateItems = store.slots.filter((slot) => slot.artistId === artistId.value && slot.date === date)
    cells.push({ key: date, date, day, available: dateItems.filter((slot) => slot.status === 'AVAILABLE').length, booked: dateItems.filter((slot) => slot.status === 'BOOKED').length, past: dateObject < today })
  }
  return cells
})
const requirement = reactive<BookingRequirement>({ scene: '', peopleCount: 1, style: '', roleAndOutfit: '', areaPreference: '广州大学城·小谷围岛公共区域', allergyNotes: '', referenceImages: [] })
const scenes = ['高校舞台', '写真 / 毕业拍摄', '二次元 / 角色', '日常 / 活动']
const styles = ['清冷', '日系', '法式', '古典', '甜美', '创意', '角色还原']

onLoad((options) => {
  artistId.value = typeof options?.artistId === 'string' ? options.artistId : ''
  serviceId.value = typeof options?.serviceId === 'string' ? options.serviceId : ''
  selectedDate.value = dates.value[0] ?? ''
  if (selectedDate.value) {
    const initial = new Date(`${selectedDate.value}T00:00:00`)
    monthCursor.value = new Date(initial.getFullYear(), initial.getMonth(), 1)
  }
})

function chooseDate(date: string) {
  selectedDate.value = date
  selectedSlotId.value = ''
}

function shiftMonth(delta: number) {
  monthCursor.value = new Date(monthCursor.value.getFullYear(), monthCursor.value.getMonth() + delta, 1)
}

function nextStep() {
  if (!selectedSlotId.value) {
    uni.showToast({ title: '请选择可约时段', icon: 'none' })
    return
  }
  step.value = 2
}

function chooseReferences() {
  uni.chooseImage({
    count: 6 - requirement.referenceImages.length,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: ({ tempFilePaths }) => { requirement.referenceImages.push(...tempFilePaths.slice(0, 6 - requirement.referenceImages.length)) },
  })
}

async function submit() {
  if (!artist.value || !service.value || !selectedSlotId.value) return
  submitting.value = true
  try {
    const order = store.createOrder({ artistId: artist.value.id, serviceId: service.value.id, slotId: selectedSlotId.value, requirement: { ...requirement, referenceImages: [...requirement.referenceImages] } })
    uni.showToast({ title: '预约需求已提交', icon: 'success' })
    setTimeout(() => navigate('/pages/order/detail', { id: order.id }), 500)
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '提交失败，请重试', icon: 'none' })
  } finally {
    submitting.value = false
  }
}
</script>
<template>
  <view class="page booking-page">
    <AphroHeader back title="预约" :eyebrow="`BOOKING · 0${step}`" />
    <template v-if="artist && service">
      <view class="booking-head"><text class="booking-head__artist">{{ artist.displayName }} · {{ artist.areaName }}</text><text class="booking-head__service">{{ service.name }}</text><view><text>{{ currency(service.priceFrom) }} 起</text><text>约 {{ service.durationMin }} 分钟</text></view></view>
      <view class="progress"><view :class="{ active: step >= 1 }"><text>01</text><text>选择档期</text></view><view class="progress__line" /><view :class="{ active: step >= 2 }"><text>02</text><text>填写需求</text></view></view>
      <template v-if="step === 1">
        <view class="section-heading"><view><text class="eyebrow">SELECT A DATE</text><text class="section-heading__title">选择日期</text></view></view>
        <view class="calendar surface">
          <view class="calendar__head"><text>{{ monthLabel }}</text><view><button aria-label="上个月" @tap="shiftMonth(-1)">‹</button><button aria-label="下个月" @tap="shiftMonth(1)">›</button></view></view>
          <view class="calendar__week"><text v-for="week in ['日', '一', '二', '三', '四', '五', '六']" :key="week">{{ week }}</text></view>
          <view class="calendar__grid"><view v-for="(cell, index) in calendarCells" :key="cell?.key || `blank-${index}`" class="calendar__cell"><button v-if="cell" :disabled="cell.past || !cell.available" :class="{ active: selectedDate === cell.date, full: !cell.available && cell.booked }" @tap="chooseDate(cell.date)"><text>{{ cell.day }}</text><text>{{ cell.available ? '可约' : cell.booked ? '已满' : '无档期' }}</text></button></view></view>
        </view>
        <view class="section-heading"><view><text class="eyebrow">AVAILABLE TIME</text><text class="section-heading__title">{{ selectedDate ? shortDate(selectedDate) : '请选择可约日期' }}</text></view></view>
        <view class="time-grid"><button v-for="slot in dateSlots" :key="slot.id" :class="{ active: selectedSlotId === slot.id }" @tap="selectedSlotId = slot.id"><text>{{ slot.startAt }}</text><text>至 {{ slot.endAt }}</text><text>{{ selectedSlotId === slot.id ? '已选择' : '可约' }}</text></button></view>
        <view class="calendar-note"><text>档期说明</text><text>提交前会再次检查冲突；待确认订单不会永久锁定时段，妆造师确认后才正式占用。</text></view>
      </template>
      <template v-else>
        <view class="section-heading"><view><text class="eyebrow">YOUR REQUIREMENT</text><text class="section-heading__title">告诉妆造师你的需求</text></view></view>
        <text class="field-label">使用场景 *</text><view class="chips"><button v-for="item in scenes" :key="item" class="chip" :class="{ 'chip--active': requirement.scene === item }" @tap="requirement.scene = item">{{ item }}</button></view>
        <text class="field-label">期望风格 *</text><scroll-view class="style-scroll" scroll-x :show-scrollbar="false"><view class="chips chips--nowrap"><button v-for="item in styles" :key="item" class="chip" :class="{ 'chip--active': requirement.style === item }" @tap="requirement.style = item">{{ item }}</button></view></scroll-view>
        <text class="field-label">人数 *</text><view class="counter"><button @tap="requirement.peopleCount = Math.max(1, requirement.peopleCount - 1)">−</button><text>{{ requirement.peopleCount }} 人</text><button @tap="requirement.peopleCount += 1">＋</button></view><text v-if="requirement.peopleCount > 1" class="field-tip">多人妆造需由妆造师确认总时长与加项。</text>
        <text class="field-label">角色 / 服装说明</text><textarea v-model="requirement.roleAndOutfit" class="textarea" maxlength="300" placeholder="例如服装颜色、角色设定、舞台灯光或拍摄风格" />
        <text class="field-label">地点偏好 *</text><input v-model="requirement.areaPreference" class="input" maxlength="80" placeholder="订单确认前请只填写片区或公共地点偏好" />
        <text class="field-label">过敏与特殊需求</text><textarea v-model="requirement.allergyNotes" class="textarea textarea--short" maxlength="200" placeholder="没有可填写“无”；此处不用于医疗诊断" />
        <text class="field-label">参考图（最多 6 张）</text><view class="references"><view v-for="(image, index) in requirement.referenceImages" :key="image" class="reference"><image :src="image" mode="aspectFill" /><button @tap="requirement.referenceImages.splice(index, 1)">×</button></view><button v-if="requirement.referenceImages.length < 6" class="reference-add" @tap="chooseReferences"><text>＋</text><text>服装 / 角色 / 妆面</text></button></view>
        <view class="pricing"><view><text>服务起价</text><text>{{ currency(service.priceFrom) }}</text></view><view><text>加项</text><text>需求确认后锁定</text></view><view class="pricing__deposit"><text>模拟定金（10%）</text><text>{{ currency(service.priceFrom * 0.1) }}</text></view></view>
        <view class="test-banner">测试流程，不产生真实支付。页面不会调用微信支付 SDK；只记录模拟定金状态。</view>
      </template>
      <view class="sticky-action"><view v-if="step === 2" class="sticky-action__row"><AphroButton variant="secondary" :block="false" @tap="step = 1">返回改档期</AphroButton><AphroButton :block="false" :loading="submitting" @tap="submit">提交预约需求</AphroButton></view><AphroButton v-else @tap="nextStep">下一步 · 填写需求</AphroButton></view>
    </template>
    <EmptyState v-else title="预约信息不可用" description="妆造师或服务可能已暂停，返回主页重新选择。" />
  </view>
</template>
<style scoped lang="scss">
.booking-page { padding-bottom: calc(170rpx + var(--aphro-safe-bottom)); }.booking-head { margin: 0 -40rpx; padding: 38rpx 40rpx; background: var(--aphro-stone); }.booking-head__artist { display: block; color: #675f57; font-size: 22rpx; }.booking-head__service { display: block; margin-top: 10rpx; font-family: "Songti SC", STSong, serif; font-size: 40rpx; }.booking-head view { margin-top: 18rpx; display: flex; gap: 30rpx; color: #675f57; font-size: 23rpx; }
.progress { margin: 36rpx 0 12rpx; display: flex; align-items: center; justify-content: center; }.progress > view:not(.progress__line) { display: flex; flex-direction: column; align-items: center; gap: 5rpx; color: var(--aphro-muted); font-size: 20rpx; }.progress > view.active { color: var(--aphro-graphite); }.progress > view text:first-child { width: 50rpx; height: 50rpx; display: flex; align-items: center; justify-content: center; border: 1rpx solid var(--aphro-line); border-radius: 50%; }.progress > view.active text:first-child { border-color: var(--aphro-gold); background: rgba(181,154,106,.12); }.progress__line { width: 160rpx; height: 1rpx; margin: 0 22rpx 28rpx; background: var(--aphro-line); }
.style-scroll { width: calc(100% + 40rpx); }.calendar { padding: 24rpx 18rpx 20rpx; }.calendar__head { min-height: 76rpx; padding: 0 12rpx; display: flex; align-items: center; justify-content: space-between; }.calendar__head > text { font-family: "Songti SC", STSong, serif; font-size: 31rpx; }.calendar__head > view { display: flex; }.calendar__head button { width: 76rpx; height: 76rpx; margin: 0; padding: 0; background: transparent; color: var(--aphro-gold); font-family: serif; font-size: 42rpx; }.calendar__week, .calendar__grid { display: grid; grid-template-columns: repeat(7, 1fr); }.calendar__week text { height: 58rpx; display: flex; align-items: center; justify-content: center; color: var(--aphro-muted); font-size: 20rpx; }.calendar__cell { min-height: 92rpx; padding: 3rpx; }.calendar__cell button { width: 100%; min-height: 86rpx; margin: 0; padding: 8rpx 2rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1rpx solid transparent; border-radius: 12rpx; background: transparent; color: var(--aphro-graphite); line-height: 1.15; }.calendar__cell button text:first-child { font-family: serif; font-size: 25rpx; }.calendar__cell button text:last-child { margin-top: 6rpx; color: var(--aphro-success); font-size: 15rpx; }.calendar__cell button.active { border-color: var(--aphro-graphite); background: var(--aphro-graphite); color: var(--aphro-paper); }.calendar__cell button.active text:last-child { color: var(--aphro-gold); }.calendar__cell button[disabled] { opacity: .42; }.calendar__cell button.full { opacity: .65; }.calendar__cell button.full text:last-child { color: var(--aphro-risk); }
.time-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16rpx; }.time-grid button { min-height: 138rpx; margin: 0; padding: 20rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); color: var(--aphro-graphite); }.time-grid button text { display: block; font-size: 21rpx; }.time-grid button text:first-child { font-family: serif; font-size: 32rpx; }.time-grid button text:last-child { margin-top: 7rpx; color: var(--aphro-success); font-size: 19rpx; }.time-grid button.active { border-color: var(--aphro-graphite); background: var(--aphro-graphite); color: var(--aphro-paper); }.time-grid button.active text:last-child { color: var(--aphro-gold); }.calendar-note { margin-top: 28rpx; padding: 24rpx; background: rgba(213,200,184,.35); color: var(--aphro-muted); font-size: 22rpx; }.calendar-note text { display: block; }.calendar-note text:first-child { margin-bottom: 6rpx; color: var(--aphro-graphite); font-weight: 600; }
.chips--nowrap { flex-wrap: nowrap; padding-right: 40rpx; }.counter { width: 280rpx; min-height: 88rpx; display: flex; align-items: center; justify-content: space-between; border: 1rpx solid var(--aphro-line); border-radius: 14rpx; background: var(--aphro-paper); }.counter button { width: 88rpx; height: 88rpx; margin: 0; padding: 0; background: transparent; font-size: 34rpx; }.field-tip { display: block; margin-top: 10rpx; color: var(--aphro-gold); font-size: 22rpx; }.textarea--short { min-height: 150rpx; }
.references { display: flex; flex-wrap: wrap; gap: 14rpx; }.reference { position: relative; width: 180rpx; height: 180rpx; overflow: hidden; border-radius: 12rpx; }.reference image { width: 100%; height: 100%; }.reference button { position: absolute; right: 6rpx; top: 6rpx; width: 48rpx; height: 48rpx; margin: 0; padding: 0; border-radius: 50%; background: rgba(37,36,33,.72); color: white; line-height: 44rpx; }.reference-add { width: 180rpx; height: 180rpx; margin: 0; padding: 16rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10rpx; border: 1rpx dashed var(--aphro-stone); border-radius: 12rpx; background: var(--aphro-paper); color: var(--aphro-muted); font-size: 20rpx; }.reference-add text:first-child { font-size: 38rpx; }
.pricing { margin-top: 48rpx; padding: 24rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); }.pricing view { min-height: 70rpx; display: flex; align-items: center; justify-content: space-between; color: var(--aphro-muted); font-size: 23rpx; }.pricing__deposit { padding-top: 10rpx; border-top: 1rpx solid var(--aphro-line); color: var(--aphro-graphite) !important; font-weight: 600; }.sticky-action__row { display: flex; gap: 14rpx; }.sticky-action__row :deep(.button:first-child) { flex: 0 0 220rpx; }.sticky-action__row :deep(.button:last-child) { flex: 1; }
</style>

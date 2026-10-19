<script setup lang="ts">
import { isRegistered } from '@/utils/authAccess'
import { registeredUiAction } from '@/utils/registeredUi'

import { computed, ref, watch } from 'vue'
import XiamiIcon from './XiamiIcon.vue'

const props = withDefaults(defineProps<{ modelValue: string; markedDates?: string[]; blockedDates?: string[]; minimumDate?: string; maximumDate?: string }>(), { markedDates: () => [], blockedDates: () => [], minimumDate: '', maximumDate: '' })
const emit = defineEmits<{ 'update:modelValue': [value: string]; month: [value: string] }>()
const initial = props.modelValue ? new Date(`${props.modelValue}T12:00:00`) : new Date()
const month = ref(new Date(initial.getFullYear(), initial.getMonth(), 1))
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
const title = computed(() => `${month.value.getFullYear()} 年 ${month.value.getMonth() + 1} 月`)
const days = computed(() => {
  const start = new Date(month.value)
  const offset = (start.getDay() + 6) % 7
  const dayCount = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
  start.setDate(1 - offset)
  return Array.from({ length: Math.ceil((offset + dayCount) / 7) * 7 }, (_, index) => {
    const date = new Date(start); date.setDate(start.getDate() + index)
    const value = dateKey(date)
    return { value, label: date.getDate(), currentMonth: date.getMonth() === month.value.getMonth(), today: value === dateKey(new Date()), marked: props.markedDates.includes(value), blocked: props.blockedDates.includes(value), unavailable: Boolean(props.minimumDate && value < props.minimumDate || props.maximumDate && value > props.maximumDate) }
  })
})
function move(amount: number) { month.value = new Date(month.value.getFullYear(), month.value.getMonth() + amount, 1); emit('month', dateKey(month.value).slice(0, 7)) }
watch(() => props.modelValue, (value) => { if (!value) return; const date = new Date(`${value}T12:00:00`); if (!Number.isNaN(date.getTime())) month.value = new Date(date.getFullYear(), date.getMonth(), 1) })
</script>

<template>
  <view class="month-calendar surface">
    <view class="month-calendar__head"><button aria-label="上个月" @tap="registeredUiAction(() => { move(-1) })"><XiamiIcon name="chevron-left" tone="text" :size="20" /></button><text>{{ title }}</text><button aria-label="下个月" @tap="registeredUiAction(() => { move(1) })"><XiamiIcon name="chevron-right" tone="text" :size="20" /></button></view>
    <view class="month-calendar__grid"><text v-for="day in weekdays" :key="day" class="weekday">{{ day }}</text><button v-for="day in days" :key="day.value" :disabled="isRegistered() && (day.unavailable)" :aria-label="`${day.value}${day.marked ? ' 有预约' : ''}${day.blocked ? ' 有休息时段' : ''}`" :aria-pressed="modelValue === day.value" :class="{ selected: modelValue === day.value, outside: !day.currentMonth, today: day.today }" @tap="registeredUiAction(() => { emit('update:modelValue', day.value) })"><text>{{ day.label }}</text><view class="calendar-marks"><text v-if="day.marked">约</text><text v-if="day.blocked" class="calendar-mark--blocked">休</text></view></button></view>
    <view class="month-calendar__legend"><text>约：有预约</text><text>休：有休息时段</text><text>圈线：今天</text></view>
  </view>
</template>

<style scoped lang="scss">
.month-calendar { padding: 12px 8px; }
.month-calendar__head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.month-calendar__head > text { font-size: 16px; font-weight: 600; }
.month-calendar__head button { width: 44px; min-height: 44px; margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; }
.month-calendar__grid { display: grid; grid-template-columns: repeat(7, minmax(44px, 1fr)); gap: 0; }
.weekday { padding-bottom: 10px; color: var(--makeup-secondary); font-size: 13px; text-align: center; }
.month-calendar__grid button { position: relative; width: 100%; height: 44px; min-height: 44px; margin: 0; padding: 4px 0; border: 1px solid transparent; border-radius: 8px; display: flex; flex-direction: column; justify-content: center; align-items: center; background: transparent; color: var(--makeup-text); font-size: 15px; line-height: 1.4; }
.month-calendar__grid button.outside { color: var(--makeup-secondary); }
.month-calendar__grid button[disabled] { opacity: .4; }
.month-calendar__grid button.today { border-color: var(--makeup-primary); }
.month-calendar__grid button.selected { background: var(--makeup-primary); color: var(--makeup-card); }
.calendar-marks { min-height: 12px; display: flex; gap: 3px; font-size: 9px; line-height: 12px; color: var(--makeup-primary); }
.calendar-mark--blocked { border-bottom: 1px solid currentColor; }
.selected .calendar-marks { color: var(--makeup-card); }
.month-calendar__legend { margin: 12px 4px 0; display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--makeup-secondary); font-size: 12px; }
@media (max-width: 360px) { .month-calendar { margin-left: -32rpx; margin-right: -32rpx; padding: 12px 0; border-left: 0; border-right: 0; border-radius: 0; } }
</style>

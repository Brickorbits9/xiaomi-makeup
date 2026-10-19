<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { AreaOption } from '@makeup-tool/contracts'
import { CAMPUS_AREAS } from '@makeup-tool/validation'
import XiamiIcon from './XiamiIcon.vue'
import CampusAreaOptions from './CampusAreaOptions.vue'
import { registeredUiAction } from '@/utils/registeredUi'

const props = withDefaults(defineProps<{ modelValue: string; areas: AreaOption[]; disabled?: boolean; hideTrigger?: boolean; placeholder?: string; title?: string }>(), { disabled: false, hideTrigger: false, placeholder: '请选择地区', title: '选择服务地区' })
const emit = defineEmits<{ select: [id: string] }>()
const opened = ref(false)
const root = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
let previousFocus: HTMLElement | null = null
const label = computed(() => CAMPUS_AREAS.find((area) => area.id === props.modelValue)?.name || props.areas.find((area) => area.id === props.modelValue)?.name || props.placeholder)
function element() {
  // #ifdef H5
  return root.value instanceof HTMLElement ? root.value : root.value?.$el
  // #endif
}
function open() {
  if (props.disabled) return
  registeredUiAction(() => {
    // #ifdef H5
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // #endif
    opened.value = true
    void nextTick(() => {
      // #ifdef H5
      element()?.querySelector<HTMLElement>('.campus-picker__close')?.focus()
      // #endif
    })
  })
}
// Dismissing the sheet never changes a service region or asks for account access.
function close() {
  opened.value = false
  // #ifdef H5
  if (previousFocus?.isConnected) previousFocus.focus()
  // #endif
}
function selectArea(id: string) {
  if (props.disabled || !CAMPUS_AREAS.some((area) => area.id === id && area.enabled) || props.areas.find((area) => area.id === id)?.enabled === false) return
  emit('select', id); close()
}
watch(() => props.disabled, (disabled) => { if (disabled) close() })
function onKeydown(event: KeyboardEvent) {
  // #ifdef H5
  const container = element()
  if (!container || event.defaultPrevented) return
  if (opened.value && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return }
  if (!(event.target instanceof HTMLElement) || !container.contains(event.target)) return
  if (opened.value && event.key === 'Tab') {
    const buttons = [...container.querySelectorAll<HTMLElement>('.campus-picker__sheet [tabindex="0"]:not([disabled])')]
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  if (event.repeat || !['Enter', ' '].includes(event.key)) return
  const button = event.target.closest<HTMLElement>('uni-button[tabindex="0"]')
  if (!button || button.hasAttribute('disabled')) return
  event.preventDefault(); event.stopPropagation(); button.click()
  // #endif
}
onMounted(() => {
  // #ifdef H5
  document.addEventListener('keydown', onKeydown, true)
  // #endif
})
onUnmounted(() => {
  // #ifdef H5
  document.removeEventListener('keydown', onKeydown, true)
  // #endif
})
defineExpose({ open, close })
</script>

<template>
  <view ref="root" class="campus-picker">
    <button v-if="!hideTrigger" tabindex="0" role="button" class="input campus-picker__trigger" :disabled="disabled" :aria-label="`${title}，当前${label}`" :aria-expanded="opened" @tap="registeredUiAction(open, $event)"><text>{{ label }}</text><XiamiIcon name="chevron-down" :size="16" /></button>
    <view v-if="opened" class="campus-picker__mask" @tap="close"><view class="campus-picker__sheet" role="dialog" aria-modal="true" :aria-label="title" @tap.stop><view class="campus-picker__heading"><view><text class="campus-picker__title">{{ title }}</text><text class="campus-picker__hint">当前开放 2 个校区，其余校区暂未开放</text></view><button tabindex="0" role="button" class="campus-picker__close" aria-label="关闭地区选择" @tap="close"><XiamiIcon name="close" tone="muted" :size="22" /></button></view><scroll-view class="campus-picker__scroll" scroll-y :show-scrollbar="true"><CampusAreaOptions :areas="areas" :selected-ids="modelValue ? [modelValue] : []" @select="registeredUiAction(selectArea, $event)" /></scroll-view><button tabindex="0" role="button" class="campus-picker__cancel" @tap="close">取消</button></view></view>
  </view>
</template>

<style scoped lang="scss">
.campus-picker__trigger { width: 100%; min-width: 0; margin: 0; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; color: var(--makeup-text); text-align: left; font-size: 14px; line-height: 1.6; }
.campus-picker__trigger text { min-width: 0; white-space: normal; word-break: break-all; }
.campus-picker button::after { border: 0; }
.campus-picker__mask { position: fixed; inset: 0; bottom: var(--window-bottom, 0px); z-index: 160; display: flex; align-items: flex-end; background: rgba(38, 28, 31, .38); }
.campus-picker__sheet { width: 100%; max-width: 560px; max-height: 90vh; margin: 0 auto; padding: 28rpx 32rpx calc(24rpx + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; border-radius: 16px 16px 0 0; background: var(--makeup-bg); }
.campus-picker__heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; margin-bottom: 24rpx; }
.campus-picker__title { display: block; color: var(--makeup-text); font-size: 18px; font-weight: 600; line-height: 1.5; }
.campus-picker__hint { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.6; }
.campus-picker__close { width: 44px; min-height: 44px; margin: -8rpx -12rpx 0 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: center; background: transparent; }
.campus-picker__scroll { height: 60vh; max-height: 420px; }
.campus-picker__cancel { width: 100%; min-height: 44px; margin: 20rpx 0 0; background: var(--makeup-card); color: var(--makeup-secondary); font-size: 14px; }
.campus-picker button:focus-visible { outline: 2px solid var(--makeup-primary); outline-offset: 2px; }
</style>

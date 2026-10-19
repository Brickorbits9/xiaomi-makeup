<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { AreaOption } from '@makeup-tool/contracts'
import { CAMPUS_AREAS } from '@makeup-tool/validation'
import XiamiIcon from './XiamiIcon.vue'
import { registeredUiAction } from '@/utils/registeredUi'

const props = withDefaults(defineProps<{ areas: AreaOption[]; selectedIds?: string[]; allowAll?: boolean }>(), { selectedIds: () => [], allowAll: false })
const emit = defineEmits<{ select: [id: string] }>()
const root = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
// Keep the requested campus order and hide legacy districts retained for historical records.
const campuses = computed(() => CAMPUS_AREAS.map((campus) => ({ ...campus, enabled: campus.enabled && props.areas.find((area) => area.id === campus.id)?.enabled !== false })))
function selectArea(id: string) {
  if (id === '' ? !props.allowAll : !campuses.value.some((area) => area.id === id && area.enabled)) return
  emit('select', id)
}
function activateButton(event: KeyboardEvent) {
  // #ifdef H5
  if (event.defaultPrevented || event.repeat || !['Enter', ' '].includes(event.key) || !(event.target instanceof HTMLElement)) return
  const element = root.value instanceof HTMLElement ? root.value : root.value?.$el
  const button = event.target.closest<HTMLElement>('uni-button[tabindex="0"]')
  if (!element || !button || !element.contains(button) || button.hasAttribute('disabled')) return
  event.preventDefault(); button.click()
  // #endif
}
onMounted(() => {
  // #ifdef H5
  document.addEventListener('keydown', activateButton)
  // #endif
})
onUnmounted(() => {
  // #ifdef H5
  document.removeEventListener('keydown', activateButton)
  // #endif
})
</script>

<template>
  <view ref="root" class="campus-options" role="group" aria-label="服务地区">
    <button v-if="allowAll" tabindex="0" role="button" class="campus-option" :class="{ 'campus-option--selected': !selectedIds.length }" :aria-pressed="!selectedIds.length" @tap="registeredUiAction(() => { selectArea('') })"><XiamiIcon name="location" :size="21" /><text class="campus-option__name">全部开放地区</text><XiamiIcon v-if="!selectedIds.length" name="check" :size="18" /></button>
    <template v-for="area in campuses" :key="area.id">
      <button v-if="area.enabled" tabindex="0" role="button" class="campus-option" :class="{ 'campus-option--selected': selectedIds.includes(area.id) }" :aria-pressed="selectedIds.includes(area.id)" :aria-label="`${area.name}，已开放${selectedIds.includes(area.id) ? '，已选中' : ''}`" @tap="registeredUiAction(() => { selectArea(area.id) })"><XiamiIcon name="location" :size="21" /><view class="campus-option__body"><text class="campus-option__name">{{ area.name }}</text><text class="campus-option__status">已开放</text></view><XiamiIcon v-if="selectedIds.includes(area.id)" name="check" :size="18" /></button>
      <view v-else class="campus-option campus-option--disabled" role="button" aria-disabled="true" :aria-label="`${area.name}，暂未开放`"><XiamiIcon name="location" tone="muted" :size="21" /><view class="campus-option__body"><text class="campus-option__name">{{ area.name }}</text><text class="campus-option__status">暂未开放</text></view></view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.campus-options { display: flex; flex-direction: column; gap: 12rpx; }
.campus-option { width: 100%; min-height: 64px; margin: 0; padding: 20rpx 24rpx; display: flex; align-items: center; gap: 20rpx; box-sizing: border-box; border: 1px solid var(--makeup-border); border-radius: 10px; background: var(--makeup-card); color: var(--makeup-text); text-align: left; line-height: 1.5; }
.campus-option::after { border: 0; }
.campus-option__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.campus-option__name { flex: 1; min-width: 0; font-size: 14px; line-height: 1.6; white-space: normal; word-break: break-all; }
.campus-option__status { color: var(--makeup-primary); font-size: 11px; line-height: 1.5; }
.campus-option--selected { border-color: var(--makeup-primary); background: var(--makeup-soft); }
.campus-option--disabled { border-color: #E2E2E2; background: #F3F3F3; color: #909090; cursor: default; }
.campus-option--disabled .campus-option__status { color: #929292; }
.campus-option--disabled .xiami-icon { opacity: .65; }
.campus-option:focus-visible { outline: 2px solid var(--makeup-primary); outline-offset: 2px; }
</style>

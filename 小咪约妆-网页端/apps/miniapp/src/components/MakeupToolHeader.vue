<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import XiamiIcon from './XiamiIcon.vue'
import BrandSignature from './BrandSignature.vue'
import { requireRegisteredAction } from '@/utils/authAccess'
withDefaults(defineProps<{ title?: string; back?: boolean; area?: string }>(), { title: '', back: false, area: '' })
defineEmits<{ area: [] }>()
const layoutStyle = ref<Record<string, string>>({})
function updateLayout() {
  // #ifdef MP-WEIXIN
  try {
    const windowInfo = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
    const statusBarHeight = Math.max(0, windowInfo.statusBarHeight || 0)
    const capsule = uni.getMenuButtonBoundingClientRect()
    layoutStyle.value = { '--header-safe-top': `${statusBarHeight}px` }
    if (capsule.width > 0 && capsule.height > 0 && capsule.left > 0 && capsule.right <= windowInfo.windowWidth && capsule.top >= statusBarHeight) {
      layoutStyle.value = {
        ...layoutStyle.value,
        '--header-right-inset': `${windowInfo.windowWidth - capsule.left + 10}px`,
        '--header-bar-height': `${Math.max(44, capsule.height + (capsule.top - statusBarHeight) * 2)}px`,
      }
    }
  } catch { /* Use the conservative capsule inset until platform geometry is available. */ }
  // #endif
}
updateLayout()
onMounted(() => {
  // #ifdef MP-WEIXIN
  updateLayout()
  if (typeof uni.onWindowResize === 'function') uni.onWindowResize(updateLayout)
  // #endif
})
onUnmounted(() => {
  // #ifdef MP-WEIXIN
  if (typeof uni.offWindowResize === 'function') uni.offWindowResize(updateLayout)
  // #endif
})
function goBack() {
  if (getCurrentPages().length > 1) uni.navigateBack()
  else uni.switchTab({ url: '/pages/home/index' })
}
</script>
<template>
  <view class="header" :style="layoutStyle">
    <view class="header__safe" />
    <view class="header__bar" :class="{ 'header__bar--back': back }">
      <button v-if="back" class="header__back" aria-label="返回上一页" @tap="goBack"><XiamiIcon name="chevron-left" tone="text" :size="22" /></button>
      <view v-else class="header__brand"><BrandSignature layout="inline" compact /></view>
      <text v-if="title" class="header__title">{{ title }}</text>
      <button v-if="area" class="header__area" aria-label="选择服务地区" @tap="requireRegisteredAction() && $emit('area')"><text>{{ area }}</text><XiamiIcon name="chevron-down" tone="muted" :size="14" /></button>
      <view v-else-if="back" class="header__spacer" />
    </view>
  </view>
</template>
<style scoped lang="scss">
.header { position: relative; z-index: 30; margin: 0 -32rpx; background: var(--makeup-bg); }
.header__safe { height: var(--header-safe-top, var(--status-bar-height, 0px)); }
.header__bar { min-height: var(--header-bar-height, 60px); padding: 0 32rpx; display: flex; align-items: center; gap: 8px; }
.header__brand { display: flex; align-items: center; gap: 7px; color: var(--makeup-text); font-size: 18px; font-weight: 650; letter-spacing: .5px; white-space: nowrap; }
.header__back { width: 44px; min-height: 44px; margin: 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: flex-start; background: transparent; }
.header__title { display: block; flex: 1; min-width: 0; overflow: hidden; text-align: right; text-overflow: ellipsis; white-space: nowrap; color: var(--makeup-secondary); font-size: 14px; font-weight: 500; }
.header__bar--back .header__title { color: var(--makeup-text); font-size: 16px; font-weight: 600; }
.header__area { min-height: 44px; min-width: 44px; margin: 0 0 0 auto; padding: 0; display: flex; align-items: center; justify-content: flex-end; gap: 4px; background: transparent; color: var(--makeup-secondary); font-size: 13px; line-height: 1.4; }
.header__area text { max-width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.header__spacer { display: none; }
/* #ifdef H5 */
.header__safe { height: env(safe-area-inset-top, 0px); }
/* #endif */
/* #ifdef MP-WEIXIN */
.header__bar { padding-right: var(--header-right-inset, 104px); }
/* #endif */
</style>

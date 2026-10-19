<script setup lang="ts">
import XiamiIcon from './XiamiIcon.vue'
import { shareBrowserPage } from '@/services/browserCapabilities'
import { registeredUiAction } from '@/utils/registeredUi'
defineProps<{ title: string; path: string }>()
</script>
<template><button class="browser-share" aria-label="分享当前页面" @tap="registeredUiAction(() => shareBrowserPage(title, path))"><XiamiIcon name="arrow-right" :size="18" /><text>分享页面</text></button></template>
<style scoped lang="scss">
.browser-share { margin: 12px 0 0 auto; padding: 8px 12px; display: flex; align-items: center; gap: 8px; background: transparent; color: var(--makeup-primary); font-size: 14px; line-height: 1.5; }
</style>

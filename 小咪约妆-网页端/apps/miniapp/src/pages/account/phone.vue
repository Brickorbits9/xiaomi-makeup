<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { onLoad } from '@dcloudio/uni-app'
// Preserve saved links to the previous binding page.
onLoad((query) => {
  const params = Object.entries(query || {}).filter(([, value]) => typeof value === 'string')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&')
  uni.redirectTo({ url: `/pages/account/login${params ? `?${params}` : ''}` })
})
</script>
<template><view class="page"><BrandLoading label="正在打开登录页" /></view></template>

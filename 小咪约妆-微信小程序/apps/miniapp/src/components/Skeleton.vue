<script setup lang="ts">
import BrandLoading from './BrandLoading.vue'
withDefaults(defineProps<{ height?: string; label?: string }>(), { height: '300rpx', label: '正在准备内容' })
</script>
<template><view class="skeleton" :style="{ minHeight: height }"><BrandLoading :label="label" /></view></template>
<style scoped lang="scss">
.skeleton { width: 100%; min-width: 0; display: flex; align-items: center; justify-content: center; }
</style>

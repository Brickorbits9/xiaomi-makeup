<script setup lang="ts">
withDefaults(defineProps<{ height?: string }>(), { height: '300rpx' })
</script>
<template><view class="skeleton" :style="{ height }" /></template>
<style scoped lang="scss">
.skeleton { width: 100%; overflow: hidden; border-radius: 18rpx; background: linear-gradient(100deg, #d8d0c5 20%, #e8e2d9 40%, #d8d0c5 60%); background-size: 220% 100%; animation: shimmer 1.4s infinite linear; }
@keyframes shimmer { to { background-position-x: -220%; } }
</style>


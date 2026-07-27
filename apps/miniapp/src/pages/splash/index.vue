<script setup lang="ts">
import { onMounted } from 'vue'

onMounted(() => {
  setTimeout(() => uni.switchTab({ url: '/pages/discover/index' }), 900)
})
</script>
<template>
  <view class="splash">
    <view class="splash__shell" /><text class="splash__brand">APHRO</text>
    <text class="splash__tagline">在附近发现值得信任的妆造师</text>
    <view class="splash__loader"><view class="splash__progress" /></view>
    <text class="splash__location">GUANGZHOU UNIVERSITY TOWN</text>
  </view>
</template>
<style scoped lang="scss">
.splash { min-height: 100vh; padding: var(--status-bar-height) 48rpx 64rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; background: var(--aphro-ivory); }
.splash__shell { width: 92rpx; height: 52rpx; border: 2rpx solid var(--aphro-gold); border-bottom: 0; border-top-left-radius: 92rpx; border-top-right-radius: 92rpx; opacity: 0.8; }
.splash__brand { margin-top: 32rpx; font-family: Didot, "Times New Roman", serif; font-size: 76rpx; letter-spacing: 18rpx; line-height: 1; }
.splash__tagline { margin-top: 30rpx; color: var(--aphro-muted); font-family: "Songti SC", STSong, serif; font-size: 26rpx; letter-spacing: 3rpx; }
.splash__loader { width: 240rpx; height: 2rpx; margin-top: 72rpx; overflow: hidden; background: var(--aphro-line); }
.splash__progress { width: 45%; height: 100%; background: var(--aphro-gold); animation: loading 900ms ease-in-out both; }
.splash__location { position: absolute; bottom: calc(52rpx + env(safe-area-inset-bottom)); color: var(--aphro-gold); font-size: 18rpx; letter-spacing: 4rpx; }
@keyframes loading { from { transform: translateX(-100%); } to { transform: translateX(220%); } }
</style>


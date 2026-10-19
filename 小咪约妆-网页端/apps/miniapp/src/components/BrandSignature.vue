<script setup lang="ts">
withDefaults(defineProps<{ layout?: 'stack' | 'inline'; compact?: boolean; showLogo?: boolean }>(), { layout: 'stack', compact: false, showLogo: true })
</script>

<template>
  <view class="brand-signature" :class="[`brand-signature--${layout}`, { 'brand-signature--compact': compact }]" role="img" aria-label="小咪约妆 · Milow Make-Up">
    <image v-if="showLogo" class="brand-signature__logo" src="/static/brand/xiami-cat-makeup-logo.png" mode="aspectFit" aria-hidden="true" />
    <view class="brand-signature__names" aria-hidden="true">
      <image class="brand-signature__zh" src="/static/brand/wordmark-zh.png" mode="aspectFit" />
      <image class="brand-signature__en" src="/static/brand/wordmark-en.png" mode="aspectFit" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.brand-signature { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 12px; max-width: 100%; }
.brand-signature--stack { flex-direction: column; }
.brand-signature__logo { width: 80px; height: 80px; flex: none; }
.brand-signature__names { display: flex; flex-direction: column; align-items: center; gap: 7px; }
.brand-signature__zh { width: 132px; height: 29px; }
.brand-signature__en { width: 156px; height: 22px; }
.brand-signature--inline .brand-signature__logo { width: 44px; height: 44px; }
.brand-signature--inline .brand-signature__names { align-items: flex-start; gap: 4px; }
.brand-signature--inline .brand-signature__zh { width: 108px; height: 24px; }
.brand-signature--inline .brand-signature__en { width: 120px; height: 17px; }
.brand-signature--compact { width: 132px; max-width: 100%; gap: 8px; }
.brand-signature--compact .brand-signature__logo { width: 28px; height: 28px; }
.brand-signature--compact .brand-signature__names { width: 96px; min-width: 0; flex: 1; gap: 2px; }
.brand-signature--compact .brand-signature__zh { width: 83.333%; max-width: 80px; height: 18px; }
.brand-signature--compact .brand-signature__en { width: 100%; max-width: 96px; height: 14px; }
</style>

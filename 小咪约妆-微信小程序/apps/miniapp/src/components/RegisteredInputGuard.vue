<script setup lang="ts">
import { isRegistered, requireRegisteredAction } from '@/utils/authAccess'
withDefaults(defineProps<{ kind?: 'input' | 'textarea' | 'picker' | 'switch' | 'checkbox'; label?: string }>(), { kind: 'input', label: '登录后填写' })
</script>
<template>
  <view class="registered-field" :class="`registered-field--${kind}`">
    <slot />
    <view v-if="!isRegistered()" class="registered-field__prompt" role="button" tabindex="0" :aria-label="label" @tap.stop="requireRegisteredAction()" @keydown.enter.stop.prevent="requireRegisteredAction()" @keydown.space.stop.prevent="requireRegisteredAction()" />
  </view>
</template>
<style scoped lang="scss">
.registered-field { position: relative; width: 100%; min-width: 0; flex: 1; }
.registered-field--input { display: flex; align-items: center; min-height: 44px; }
.registered-field--switch, .registered-field--checkbox { display: inline-flex; width: auto; flex: none; align-self: center; }
.registered-field__prompt { position: absolute; z-index: 5; top: 0; right: 0; bottom: 0; left: 0; min-height: 44px; background: transparent; }
.registered-field__prompt:focus-visible { outline: 2px solid var(--makeup-primary); outline-offset: 2px; border-radius: 8px; }
</style>

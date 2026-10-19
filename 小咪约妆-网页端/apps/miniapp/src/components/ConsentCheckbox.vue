<script setup lang="ts">
import { computed } from 'vue'
import { isRegistered, requireRegisteredAction } from '@/utils/authAccess'
const props = withDefaults(defineProps<{ modelValue: boolean; registrationRequired?: boolean }>(), { registrationRequired: false })
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const blocked = computed(() => props.registrationRequired && !isRegistered())
function allowed() { return !props.registrationRequired || requireRegisteredAction() }
function change(event: unknown) { if (!allowed()) return; const values = (event as { detail?: { value?: string[] } }).detail?.value; emit('update:modelValue', Array.isArray(values) && values.includes('consent')) }
function keyboardToggle() { if (allowed()) emit('update:modelValue', !props.modelValue) }
</script>
<template><checkbox-group @change="change"><label class="consent-row" role="checkbox" :aria-checked="modelValue" :tabindex="blocked ? -1 : 0" @keydown.enter.prevent="keyboardToggle" @keydown.space.prevent="keyboardToggle"><checkbox value="consent" :checked="modelValue" :disabled="blocked" color="#AA566F"/><text><slot/></text><view v-if="blocked" class="consent-row__prompt" role="button" tabindex="0" aria-label="登录后确认授权" @tap.stop="requireRegisteredAction()" @keydown.enter.stop.prevent="requireRegisteredAction()" @keydown.space.stop.prevent="requireRegisteredAction()" /></label></checkbox-group></template>
<style scoped lang="scss">
.consent-row { position: relative; min-height: 88rpx; cursor: pointer; }
.consent-row:focus-visible { outline: 4rpx solid var(--makeup-sage-deep); outline-offset: 4rpx; border-radius: 16rpx; }
.consent-row__prompt { position: absolute; z-index: 5; top: 0; right: 0; bottom: 0; left: 0; min-height: 44px; }
.consent-row__prompt:focus-visible { outline: 2px solid var(--makeup-primary); outline-offset: 2px; border-radius: 8px; }
</style>

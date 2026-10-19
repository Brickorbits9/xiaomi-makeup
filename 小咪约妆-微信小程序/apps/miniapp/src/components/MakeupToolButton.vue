<script setup lang="ts">
import BrandLoading from './BrandLoading.vue'
const props = withDefaults(defineProps<{ variant?: 'primary' | 'secondary' | 'danger' | 'text'; block?: boolean; loading?: boolean; loadingLabel?: string; disabled?: boolean }>(), { variant: 'primary', block: true, loading: false, loadingLabel: '正在处理，请稍候', disabled: false })
const emit = defineEmits<{ tap: [] }>()
function tap() { if (!props.disabled && !props.loading) emit('tap') }
</script>
<template><button class="button" :class="[`button--${variant}`, { 'button--block': block, 'button--busy': loading }]" :disabled="disabled || loading" :aria-label="loading ? loadingLabel : undefined" :aria-busy="loading" @tap="tap"><BrandLoading v-if="loading" variant="button" :label="loadingLabel" /><slot v-else /></button></template>
<style scoped lang="scss">
.button { min-height: 48px; margin: 0; padding: 12px 18px; border: 1px solid var(--makeup-primary); border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600; line-height: 1.5; transition: opacity 120ms ease; }
.button--block { width: 100%; }
.button--primary { background: var(--makeup-primary); color: var(--makeup-card); }
.button--secondary { border-color: var(--makeup-border); background: transparent; color: var(--makeup-primary); }
.button--danger { background: var(--makeup-error); color: var(--makeup-card); }
.button--text { min-height: 44px; border-color: transparent; padding: 10px; background: transparent; color: var(--makeup-secondary); }
.button[disabled] { opacity: .5; }
.button.button--busy[disabled] { padding: 7px 8px; background: var(--makeup-card); border-color: var(--makeup-border); opacity: 1; }
.button:active { opacity: .82; }
@media (prefers-reduced-motion: reduce) { .button { transition: none; } }
</style>

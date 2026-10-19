<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { runtimeConfig } from '@/services/api'
import { resolveImageSource } from '@/services/imageSources'
import { useMakeupToolStore } from '@/stores/makeupTool'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ src?: string; mode?: 'scaleToFill' | 'aspectFit' | 'aspectFill' | 'widthFix' | 'heightFix' | 'top' | 'bottom' | 'center' | 'left' | 'right' | 'top left' | 'top right' | 'bottom left' | 'bottom right' }>(), { src: '', mode: 'scaleToFill' })
const emit = defineEmits<{ error: [event: unknown]; load: [event: unknown] }>()
const store = useMakeupToolStore()
const source = ref(''), busy = ref(false)
let revision = 0
watch(() => [props.src, store.account?.id] as const, async ([value, account]) => {
  const request = ++revision
  source.value = ''
  if (!value) { busy.value = false; return }
  if (!runtimeConfig.isBrowser || !value.startsWith('cloud://')) { source.value = value; busy.value = false; return }
  busy.value = true
  try { const resolved = await resolveImageSource(value, account || 'guest'); if (request === revision) source.value = resolved }
  catch (cause) { if (request === revision) emit('error', cause) }
  finally { if (request === revision) busy.value = false }
}, { immediate: true })
onBeforeUnmount(() => { revision++ })
</script>
<template><image v-bind="$attrs" :src="source" :mode="mode" :aria-busy="busy" @error="emit('error', $event)" @load="emit('load', $event)" /></template>

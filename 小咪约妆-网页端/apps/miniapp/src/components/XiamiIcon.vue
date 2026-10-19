<script setup lang="ts">
// Official Phosphor regular icons, rendered to PNG for native mini-program compatibility.
withDefaults(defineProps<{ name: string; tone?: 'primary' | 'muted' | 'text' | 'white'; size?: number }>(), { tone: 'primary', size: 22 })
</script>
<template><image class="xiami-icon" :src="`/static/icons/${name}-${tone}.png`" :style="{ width: `${size}px`, height: `${size}px` }" mode="aspectFit" aria-hidden="true" /></template>
<style scoped>.xiami-icon { display: inline-block; flex: none; vertical-align: middle; }</style>

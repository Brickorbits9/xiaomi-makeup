<script setup lang="ts">
import CloudImage from './CloudImage.vue'
import { registeredUiAction } from '@/utils/registeredUi'

import { computed, ref } from 'vue'
import XiamiIcon from './XiamiIcon.vue'
import type { HomePoster, HomePosterAction } from '@/data/homePosters'

const props = withDefaults(defineProps<{ items: readonly HomePoster[]; autoplay?: boolean }>(), { autoplay: false })
const emit = defineEmits<{ open: [action: HomePosterAction] }>()
const current = ref(0)
const failedImages = ref<Record<string, boolean>>({})
const fallback: HomePoster = { id: 'brand-fallback', kind: 'brand', image: '', alt: '小咪约妆品牌海报', eyebrow: 'SOMETHING BEAUTIFUL', title: '好看的事，即将发生', enabled: true, order: 0 }
const posters = computed(() => {
  const items = props.items.filter((item) => item.enabled && (item.kind !== 'ad' || item.sponsorName.trim())).slice().sort((a, b) => a.order - b.order)
  return items.length ? items : [fallback]
})
const active = computed(() => current.value % posters.value.length)
const position = computed(() => `${String(active.value + 1).padStart(2, '0')} / ${String(posters.value.length).padStart(2, '0')}`)
function changed(event: { detail: { current: number } }) { current.value = event.detail.current }
function next() { current.value = (active.value + 1) % posters.value.length }
function open(poster: HomePoster) { if (poster.action) emit('open', poster.action) }
</script>

<template>
  <view class="home-posters" aria-label="品牌与活动海报">
    <swiper class="home-posters__stage" :current="active" :circular="posters.length > 1" :autoplay="autoplay && posters.length > 1" :interval="6500" :duration="350" :indicator-dots="false" @change="changed">
      <swiper-item v-for="poster in posters" :key="poster.id">
        <view class="poster">
          <CloudImage v-if="poster.image && !failedImages[poster.id]" class="poster__image" :src="poster.image" :aria-label="poster.alt" mode="aspectFill" @error="failedImages[poster.id] = true" />
          <view v-else class="poster__fallback" aria-hidden="true"><XiamiIcon name="image" :size="48" /></view>
          <view class="poster__copy"><text class="poster__eyebrow">{{ poster.eyebrow }}</text><text class="poster__title">{{ poster.title }}</text></view>
          <text v-if="poster.kind === 'ad'" class="poster__sponsor">广告 · {{ poster.sponsorName }}</text>
          <button v-if="poster.action" tabindex="0" role="button" class="poster__open" :aria-label="`查看：${poster.title}${poster.kind === 'ad' ? `，广告，${poster.sponsorName}` : ''}`" @tap="registeredUiAction(() => { open(poster) })" />
        </view>
      </swiper-item>
    </swiper>
    <view v-if="posters.length > 1" class="home-posters__controls">
      <text class="home-posters__position" aria-live="polite">{{ position }}</text>
      <button tabindex="0" role="button" class="home-posters__next" aria-label="下一张海报" @tap="registeredUiAction(next, $event)"><XiamiIcon name="arrow-right" :size="18" /></button>
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-posters { position: relative; overflow: hidden; border-radius: 12px; background: #F3E9E5; }
.home-posters__stage { height: 200rpx; min-height: 84px; }
.poster { position: relative; height: 100%; overflow: hidden; }
.poster__image { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }
.poster__fallback { position: absolute; top: 0; bottom: 0; right: 28rpx; width: 25%; display: flex; align-items: center; justify-content: center; }
.poster__copy { position: absolute; z-index: 1; top: 28rpx; left: 32rpx; width: 66%; display: flex; flex-direction: column; gap: 10rpx; pointer-events: none; }
.poster__eyebrow { color: var(--makeup-primary); font-size: 9px; line-height: 1.4; letter-spacing: 1px; }
.poster__title { color: var(--makeup-text); font-size: 17px; line-height: 1.5; font-weight: 600; }
.poster__sponsor { position: absolute; z-index: 1; bottom: 10rpx; left: 32rpx; width: 62%; color: var(--makeup-secondary); font-size: 11px; line-height: 1.4; pointer-events: none; }
.poster__open { position: absolute; z-index: 2; top: 0; left: 0; width: 100%; height: 100%; margin: 0; padding: 0; border-radius: 0; background: transparent; }
.home-posters__controls { position: absolute; z-index: 3; right: 8rpx; bottom: 0; display: flex; align-items: center; gap: 4rpx; }
.home-posters__position { color: var(--makeup-secondary); font-size: 10px; line-height: 1.4; font-variant-numeric: tabular-nums; }
.home-posters__next { width: 44px; height: 44px; margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; }
@media (max-width: 340px) { .poster__copy { top: 26rpx; left: 28rpx; } .poster__title { font-size: 15px; } .poster__eyebrow { font-size: 8px; letter-spacing: .6px; } }
@media (max-height: 740px) { .home-posters__stage { height: 180rpx; } .poster__copy { top: 26rpx; gap: 8rpx; } }
@media (prefers-reduced-motion: reduce) { .home-posters__stage { transition: none; } }
</style>

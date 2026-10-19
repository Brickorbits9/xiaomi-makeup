<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { registeredUiAction } from '@/utils/registeredUi'

import { ref } from 'vue'
import type { ArtistProfile, Work } from '@makeup-tool/contracts'
import XiamiIcon from './XiamiIcon.vue'
defineProps<{ work: Work; artist?: ArtistProfile; areaName: string; favorite?: boolean; favoriteCount?: number }>()
defineEmits<{ open: []; favorite: [] }>()
const imageFailed = ref(false)
</script>
<template>
  <view class="work">
    <button class="work__open" :aria-label="`查看${work.title}`" @tap="registeredUiAction(() => { $emit('open') })">
      <view class="work__visual"><CloudImage v-if="!imageFailed" class="work__image" :src="work.image" :aria-label="work.title" mode="aspectFill" @error="imageFailed = true" /><view v-else class="work__image-error"><XiamiIcon name="image" tone="muted" :size="28" /><text>图片暂未加载</text><text>点开查看详情</text></view></view>
      <view class="work__body"><text class="work__title">{{ work.title }}</text><text class="work__meta">{{ artist?.displayName || '发布者' }}</text><text class="work__context">{{ work.style }} · {{ areaName }}</text></view>
    </button>
    <view class="work__footer"><view><text class="work__price">{{ work.referencePrice > 0 ? `¥${work.referencePrice}` : '待确认' }}</text><text class="work__price-note">参考价{{ work.isDemo ? ' · 演示' : '' }}</text></view><button class="work__favorite" :class="{ 'work__favorite--active': favorite }" :aria-label="favorite ? '取消收藏' : '收藏作品'" :aria-pressed="favorite" @tap.stop="registeredUiAction(() => { $emit('favorite') })"><XiamiIcon name="heart" :tone="favorite ? 'primary' : 'muted'" :size="18" /><text>{{ favoriteCount ?? work.favoriteCount ?? 0 }}</text></button></view>
  </view>
</template>
<style scoped lang="scss">
.work { min-width: 0; }
.work__open { width: 100%; margin: 0; padding: 0; display: block; background: transparent; color: var(--makeup-text); text-align: left; line-height: 1.5; }
.work__visual { position: relative; width: 100%; padding-top: 133.333%; overflow: hidden; border-radius: 8px; background: #EDE4E2; }
.work__image { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.work__image-error { position: absolute; inset: 0; padding: 12px; display: flex; flex-direction: column; gap: 8px; align-items: center; justify-content: center; color: var(--makeup-secondary); font-size: 13px; text-align: center; }
.work__body { padding: 12px 0 0; display: flex; flex-direction: column; gap: 4px; }
.work__title { display: block; font-size: 15px; font-weight: 600; line-height: 1.5; }
.work__meta { overflow: hidden; color: var(--makeup-secondary); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.work__context { color: var(--makeup-secondary); font-size: 12px; }
.work__footer { display: flex; align-items: center; justify-content: space-between; gap: 2px; }
.work__footer > view { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px; }
.work__price { font-size: 14px; font-weight: 600; }
.work__price-note { font-size: 10px; color: var(--makeup-secondary); }
.work__favorite { min-width: 44px; min-height: 44px; margin: 0; padding: 0 2px; display: flex; align-items: center; justify-content: center; gap: 3px; background: transparent; color: var(--makeup-secondary); font-size: 12px; }
.work__favorite--active { color: var(--makeup-primary); }
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { ArtistProfile, Post } from '@aphro/contracts'
import ArtworkVisual from './ArtworkVisual.vue'

const props = defineProps<{ post: Post; artist?: ArtistProfile; favorite: boolean }>()
defineEmits<{ open: []; favorite: [] }>()
const visualHeight = computed(() => `${Math.round(340 / (props.post.media[0]?.aspectRatio || 1))}rpx`)
</script>
<template>
  <view class="card" @tap="$emit('open')">
    <ArtworkVisual :src="post.media[0]?.url" :alt="post.media[0]?.alt || post.title" :tone="post.media[0]?.tone" :height="visualHeight" :label="post.tags[0]" />
    <view class="card__body">
      <text class="card__title">{{ post.title }}</text>
      <view class="card__meta">
        <text class="card__artist">{{ artist?.displayName || '认证妆造师' }}</text>
        <button class="card__favorite" :aria-label="favorite ? '取消收藏' : '收藏'" @tap.stop="$emit('favorite')">{{ favorite ? '◆' : '◇' }}</button>
      </view>
      <text class="card__area">{{ post.areaName }}</text>
    </view>
  </view>
</template>
<style scoped lang="scss">
.card { overflow: hidden; border-radius: 18rpx; background: var(--aphro-paper); border: 1rpx solid var(--aphro-line); }
.card__body { padding: 20rpx 20rpx 22rpx; }
.card__title { display: -webkit-box; overflow: hidden; font-family: "Songti SC", STSong, serif; font-size: 29rpx; line-height: 1.38; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.card__meta { margin-top: 16rpx; display: flex; align-items: center; gap: 8rpx; }
.card__artist { flex: 1; min-width: 0; overflow: hidden; color: var(--aphro-muted); font-size: 22rpx; text-overflow: ellipsis; white-space: nowrap; }
.card__favorite { width: 64rpx; height: 64rpx; margin: -16rpx -12rpx -16rpx 0; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; color: var(--aphro-gold); font-size: 28rpx; }
.card__area { display: block; margin-top: 5rpx; overflow: hidden; color: var(--aphro-muted); font-size: 20rpx; text-overflow: ellipsis; white-space: nowrap; }
</style>


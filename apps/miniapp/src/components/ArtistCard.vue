<script setup lang="ts">
import type { ArtistProfile, Post } from '@aphro/contracts'
import ArtworkVisual from './ArtworkVisual.vue'
defineProps<{ artist: ArtistProfile; post?: Post }>()
defineEmits<{ open: [] }>()
</script>
<template>
  <view class="artist" @tap="$emit('open')">
    <ArtworkVisual :tone="post?.media[0]?.tone || artist.coverTone" :src="post?.media[0]?.url" :alt="`${artist.displayName}代表作品`" height="420rpx" :label="artist.skills[0]" />
    <view class="artist__body">
      <view class="artist__name-row"><text class="artist__name">{{ artist.displayName }}</text><text class="artist__verified">✦ 认证</text></view>
      <text class="artist__skills">{{ artist.skills.slice(0, 3).join(' · ') }}</text>
      <view class="artist__bottom"><text class="artist__area">{{ artist.areaName }}</text><text class="artist__available">{{ artist.nextAvailableLabel }}</text></view>
    </view>
  </view>
</template>
<style scoped lang="scss">
.artist { overflow: hidden; border-radius: 22rpx; background: var(--aphro-paper); border: 1rpx solid var(--aphro-line); }
.artist__body { padding: 24rpx; }
.artist__name-row { display: flex; align-items: center; gap: 12rpx; }
.artist__name { font-family: "Songti SC", STSong, serif; font-size: 34rpx; }
.artist__verified { color: var(--aphro-gold); font-size: 21rpx; font-weight: 600; }
.artist__skills { display: block; margin-top: 8rpx; color: var(--aphro-muted); font-size: 23rpx; }
.artist__bottom { margin-top: 22rpx; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.artist__area { flex: 1; overflow: hidden; color: var(--aphro-muted); font-size: 21rpx; text-overflow: ellipsis; white-space: nowrap; }
.artist__available { color: #80683e; font-size: 22rpx; font-weight: 600; }
</style>


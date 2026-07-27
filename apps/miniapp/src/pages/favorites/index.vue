<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import ArtworkCard from '@/components/ArtworkCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const uniApi = uni
const { favoritePosts, favoritePostIds } = storeToRefs(store)
const left = computed(() => favoritePosts.value.filter((_, index) => index % 2 === 0))
const right = computed(() => favoritePosts.value.filter((_, index) => index % 2 === 1))
</script>
<template>
  <view class="page">
    <AphroHeader back title="我的收藏" eyebrow="FAVORITES" />
    <view v-if="favoritePosts.length" class="grid"><view><ArtworkCard v-for="post in left" :key="post.id" :post="post" :artist="store.getArtist(post.artistId)" :favorite="favoritePostIds.includes(post.id)" @open="navigate('/pages/gallery/detail', { id: post.id })" @favorite="store.toggleFavorite(post.id)" /></view><view><ArtworkCard v-for="post in right" :key="post.id" :post="post" :artist="store.getArtist(post.artistId)" :favorite="favoritePostIds.includes(post.id)" @open="navigate('/pages/gallery/detail', { id: post.id })" @favorite="store.toggleFavorite(post.id)" /></view></view>
    <EmptyState v-else title="收藏夹还是空的" description="在作品社区遇见喜欢的风格，轻点收藏保存灵感。" action="去社区看看" @action="uniApi.switchTab({ url: '/pages/gallery/index' })" />
  </view>
</template>
<style scoped lang="scss">
.grid { padding-top: 30rpx; display: flex; gap: 20rpx; align-items: flex-start; }.grid > view { width: calc(50% - 10rpx); display: flex; flex-direction: column; gap: 20rpx; }
</style>

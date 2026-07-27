<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { ServiceType, type ArtworkRecord } from '@aphro/contracts'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import ArtworkCard from '@/components/ArtworkCard.vue'
import ArtworkVisual from '@/components/ArtworkVisual.vue'
import EmptyState from '@/components/EmptyState.vue'
import { getApprovedArtworks, runtimeConfig } from '@/services/api'
import { useAphroStore } from '@/stores/aphro'
import { currency } from '@/utils/format'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const { publicPosts, favoritePostIds } = storeToRefs(store)
const filters = ['推荐', '最新', '婚礼', '写真', '日常', '活动']
const active = ref('推荐')
const remoteArtworks = ref<ArtworkRecord[]>([])
const loadingRemote = ref(false)
const serviceMap: Record<string, ServiceType> = { 婚礼: ServiceType.WEDDING, 写真: ServiceType.PORTRAIT, 日常: ServiceType.DAILY, 活动: ServiceType.EVENT }
const filtered = computed(() => {
  if (active.value === '推荐') return publicPosts.value
  if (active.value === '最新') return [...publicPosts.value].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return publicPosts.value.filter((post) => [...post.tags, post.scene].join(' ').includes(active.value))
})
const remoteFiltered = computed(() => serviceMap[active.value] ? remoteArtworks.value.filter((item) => item.serviceType === serviceMap[active.value]) : remoteArtworks.value)
const left = computed(() => filtered.value.filter((_, index) => index % 2 === 0))
const right = computed(() => filtered.value.filter((_, index) => index % 2 === 1))
const remoteLeft = computed(() => remoteFiltered.value.filter((_, index) => index % 2 === 0))
const remoteRight = computed(() => remoteFiltered.value.filter((_, index) => index % 2 === 1))

onShow(async () => {
  if (!runtimeConfig.isApi) return
  loadingRemote.value = true
  try { remoteArtworks.value = (await getApprovedArtworks()).items }
  catch { uni.showToast({ title: '作品加载失败', icon: 'none' }) }
  finally { loadingRemote.value = false }
})
</script>
<template>
  <view class="page page--tab">
    <AphroHeader title="作品社区" eyebrow="GALLERY" />
    <view class="gallery-intro"><text class="gallery-intro__title">灵感，从真实作品开始</text><text class="gallery-intro__body">浏览已审核作品；查看价格与化妆师后再决定预约。</text></view>
    <scroll-view class="filter-scroll" scroll-x :show-scrollbar="false"><view class="filter-row"><button v-for="item in filters" :key="item" class="filter" :class="{ 'filter--active': active === item }" @tap="active = item">{{ item }}</button></view></scroll-view>
    <view v-if="runtimeConfig.isApi && remoteFiltered.length" class="waterfall"><view class="waterfall__column"><view v-for="art in remoteLeft" :key="art.id" class="remote-card" @tap="navigate('/pages/gallery/detail',{id:art.id,remote:'1'})"><ArtworkVisual :src="art.images[0]" :alt="art.description" tone="pearl" height="430rpx"/><text class="remote-card__title">{{art.description.split('\n')[0]}}</text><text class="remote-card__meta">{{currency(art.price)}} 起 · {{art.artist?.nickname||'Aphro 化妆师'}}</text></view></view><view class="waterfall__column"><view v-for="art in remoteRight" :key="art.id" class="remote-card" @tap="navigate('/pages/gallery/detail',{id:art.id,remote:'1'})"><ArtworkVisual :src="art.images[0]" :alt="art.description" tone="pearl" height="360rpx"/><text class="remote-card__title">{{art.description.split('\n')[0]}}</text><text class="remote-card__meta">{{currency(art.price)}} 起 · {{art.artist?.nickname||'Aphro 化妆师'}}</text></view></view></view>
    <view v-else-if="!runtimeConfig.isApi && filtered.length" class="waterfall"><view class="waterfall__column"><ArtworkCard v-for="post in left" :key="post.id" :post="post" :artist="store.getArtist(post.artistId)" :favorite="favoritePostIds.includes(post.id)" @open="navigate('/pages/gallery/detail', { id: post.id })" @favorite="store.toggleFavorite(post.id)" /></view><view class="waterfall__column"><ArtworkCard v-for="post in right" :key="post.id" :post="post" :artist="store.getArtist(post.artistId)" :favorite="favoritePostIds.includes(post.id)" @open="navigate('/pages/gallery/detail', { id: post.id })" @favorite="store.toggleFavorite(post.id)" /></view></view>
    <EmptyState v-else :title="loadingRemote ? '正在加载作品' : '还没有这个方向的作品'" description="换一个分类，或稍后再来看看。" action="浏览推荐" @action="active = '推荐'" />
  </view>
</template>
<style scoped lang="scss">
.gallery-intro{padding:48rpx 0 36rpx}.gallery-intro__title{display:block;font-family:"Songti SC",STSong,serif;font-size:45rpx}.gallery-intro__body{display:block;margin-top:16rpx;color:var(--aphro-muted);font-size:24rpx}.filter-scroll{width:calc(100% + 40rpx);margin-bottom:28rpx}.filter-row{display:flex;gap:12rpx;padding-right:40rpx}.filter{flex:none;min-height:72rpx;margin:0;padding:0 26rpx;border:1rpx solid var(--aphro-line);border-radius:999rpx;background:transparent;color:var(--aphro-muted);font-size:23rpx}.filter--active{border-color:var(--aphro-graphite);background:var(--aphro-graphite);color:var(--aphro-paper)}.waterfall{display:flex;gap:20rpx;align-items:flex-start}.waterfall__column{width:calc(50% - 10rpx);display:flex;flex-direction:column;gap:20rpx}.remote-card{overflow:hidden;border:1rpx solid var(--aphro-line);border-radius:12rpx;background:var(--aphro-paper)}.remote-card__title,.remote-card__meta{display:block;padding:0 18rpx}.remote-card__title{margin-top:18rpx;font-family:"Songti SC",serif;font-size:27rpx}.remote-card__meta{padding-top:8rpx;padding-bottom:20rpx;color:var(--aphro-muted);font-size:19rpx}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import ArtistCard from '@/components/ArtistCard.vue'
import ArtworkCard from '@/components/ArtworkCard.vue'
import Skeleton from '@/components/Skeleton.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const uniApi = uni
const { activeArea, featuredArtists, publicPosts, favoritePostIds } = storeToRefs(store)
const loading = ref(false)
const hotScenes = ['舞台演出', '毕业写真', '角色还原', '本周末可约']
const leadArtist = computed(() => featuredArtists.value[0])

function chooseArea() {
  const selectable = store.areas.filter((area) => area.status !== 'DISABLED')
  uni.showActionSheet({
    itemList: ['使用当前位置', ...selectable.map((area) => area.name)],
    success: ({ tapIndex }) => {
      if (tapIndex === 0) {
        uni.getLocation({ type: 'gcj02', success: () => { store.setActiveArea('area-xiaoguwei'); uni.showToast({ title: '已定位到试点区域', icon: 'none' }) }, fail: () => { store.setActiveArea('area-xiaoguwei'); uni.showToast({ title: '未授权定位，已使用小谷围岛', icon: 'none' }) } })
        return
      }
      const area = selectable[tapIndex - 1]
      if (area) store.setActiveArea(area.id)
    },
  })
}
</script>
<template>
  <view class="page page--tab">
    <AphroHeader :location="activeArea?.shortName || '小谷围岛'" @location="chooseArea" />
    <view class="hero fade-in">
      <text class="eyebrow">MODERN APHRODITE ATELIER</text>
      <text class="hero__title">在附近，发现你的妆造灵感</text>
      <text class="hero__description">从作品开始，确认风格、服务与真实可约档期。</text>
    </view>
    <button class="search" @tap="navigate('/pages/search/index')"><text class="search__icon">⌕</text><text>搜索妆造师、风格、服务或地区</text><text class="search__arrow">›</text></button>
    <view class="area-slab">
      <view><text class="eyebrow">NEARBY FOCUS</text><text class="area-slab__title">{{ activeArea?.name }}</text><text class="area-slab__description">{{ activeArea?.description }}</text></view>
      <view class="area-slab__mark"><view /></view>
    </view>
    <scroll-view class="scene-scroll" scroll-x :show-scrollbar="false"><view class="scene-row"><button v-for="scene in hotScenes" :key="scene" class="scene" @tap="navigate('/pages/search/index', { scene })">{{ scene }}</button></view></scroll-view>

    <view class="section-heading"><view><text class="eyebrow">FEATURED ARTISTS</text><text class="section-heading__title">精选妆造师</text></view><button class="section-heading__more" @tap="navigate('/pages/search/index')">查看全部 ›</button></view>
    <view v-if="loading" class="featured"><Skeleton /></view>
    <scroll-view v-else class="featured-scroll" scroll-x :show-scrollbar="false"><view class="featured-row">
      <ArtistCard v-for="artist in featuredArtists" :key="artist.id" class="featured-card" :artist="artist" :post="store.artistPosts(artist.id)[0]" @open="navigate('/pages/artist/index', { id: artist.id })" />
    </view></scroll-view>

    <view class="section-heading"><view><text class="eyebrow">CURATED GALLERY</text><text class="section-heading__title">推荐作品</text></view><button class="section-heading__more" @tap="uniApi.switchTab({ url: '/pages/gallery/index' })">进入社区 ›</button></view>
    <view class="art-grid">
      <ArtworkCard v-for="post in publicPosts.slice(0, 4)" :key="post.id" :post="post" :artist="store.getArtist(post.artistId)" :favorite="favoritePostIds.includes(post.id)" @open="navigate('/pages/gallery/detail', { id: post.id })" @favorite="store.toggleFavorite(post.id)" />
    </view>
    <view v-if="leadArtist" class="closing-note"><text class="closing-note__quote">“看中作品”不该停在收藏夹里。</text><text class="closing-note__body">Aphro 把作品、附近位置、可用档期和订单沟通放在同一条路径中。</text></view>
  </view>
</template>
<style scoped lang="scss">
.hero { padding: 54rpx 0 40rpx; }
.hero__title { display: block; max-width: 610rpx; margin-top: 16rpx; font-family: "Songti SC", STSong, serif; font-size: 54rpx; font-weight: 500; line-height: 1.28; }
.hero__description { display: block; max-width: 560rpx; margin-top: 20rpx; color: var(--aphro-muted); font-size: 25rpx; }
.search { width: 100%; min-height: 96rpx; margin: 0; padding: 0 26rpx; display: flex; align-items: center; gap: 18rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); color: var(--aphro-muted); font-size: 24rpx; text-align: left; }
.search__icon { color: var(--aphro-gold); font-size: 40rpx; }.search__arrow { margin-left: auto; font-family: serif; font-size: 42rpx; }
.area-slab { position: relative; min-height: 260rpx; margin-top: 32rpx; padding: 36rpx 180rpx 36rpx 32rpx; overflow: hidden; border-radius: 20rpx; background: var(--aphro-stone); }
.area-slab__title { display: block; margin-top: 12rpx; font-family: "Songti SC", STSong, serif; font-size: 38rpx; }.area-slab__description { display: block; margin-top: 14rpx; color: #5f574f; font-size: 23rpx; }
.area-slab__mark { position: absolute; right: -20rpx; top: 18rpx; width: 190rpx; height: 190rpx; border: 1rpx solid rgba(251, 249, 245, 0.6); border-radius: 50%; }.area-slab__mark view { position: absolute; left: 34rpx; bottom: 35rpx; width: 124rpx; height: 64rpx; border: 2rpx solid rgba(251, 249, 245, 0.72); border-bottom: 0; border-top-left-radius: 124rpx; border-top-right-radius: 124rpx; }
.scene-scroll { width: calc(100% + 40rpx); margin-top: 20rpx; }.scene-row { display: flex; gap: 14rpx; padding-right: 40rpx; }.scene { flex: none; min-height: 72rpx; margin: 0; padding: 0 24rpx; border: 1rpx solid var(--aphro-line); border-radius: 999rpx; background: transparent; color: var(--aphro-muted); font-size: 23rpx; }
.section-heading__more { margin: 0; padding: 0; background: transparent; }
.featured-scroll { width: calc(100% + 40rpx); }.featured-row { display: flex; gap: 24rpx; padding-right: 40rpx; }.featured-card { flex: none; width: 550rpx; }
.art-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20rpx; align-items: start; }
.closing-note { margin-top: 64rpx; padding: 38rpx 32rpx; border-top: 1rpx solid var(--aphro-line); border-bottom: 1rpx solid var(--aphro-line); text-align: center; }.closing-note__quote { display: block; font-family: "Songti SC", STSong, serif; font-size: 31rpx; }.closing-note__body { display: block; margin-top: 14rpx; color: var(--aphro-muted); font-size: 23rpx; }
</style>

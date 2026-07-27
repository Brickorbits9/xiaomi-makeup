<script setup lang="ts">
import { computed, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import type { SearchFilters } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import ArtistCard from '@/components/ArtistCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const scenes = ['', '高校舞台', '写真', '二次元 / 角色', '日常 / 活动']
const styles = ['', '清冷', '日系', '法式', '古典', '甜美', '创意', '角色还原']
const sortOptions: Array<{ label: string; value: SearchFilters['sort'] }> = [{ label: '综合', value: 'RECOMMENDED' }, { label: '评分', value: 'RATING' }, { label: '近期可约', value: 'AVAILABILITY' }]
const filters = reactive<SearchFilters>({ query: '', areaId: 'area-xiaoguwei', scene: '', style: '', sort: 'RECOMMENDED' })
const results = computed(() => store.searchArtists(filters))

function setPrice(price: number) {
  if (price) filters.priceMax = price
  else delete filters.priceMax
}

function clearFilters() {
  filters.query = ''
  filters.scene = ''
  filters.style = ''
  filters.date = ''
  delete filters.priceMax
}

onLoad((options) => {
  if (typeof options?.scene === 'string') filters.scene = decodeURIComponent(options.scene).replace('舞台演出', '高校舞台').replace('毕业写真', '写真').replace('角色还原', '二次元 / 角色').replace('本周末可约', '')
})
</script>
<template>
  <view class="page">
    <AphroHeader back title="搜索与筛选" eyebrow="DISCOVER" />
    <view class="search-box"><text class="search-box__icon">⌕</text><input v-model="filters.query" class="search-box__input" confirm-type="search" placeholder="妆造师、风格、服务或地区" /></view>
    <view class="filter-section"><text class="field-label">场景</text><view class="chips"><button v-for="scene in scenes" :key="scene || 'all'" class="chip" :class="{ 'chip--active': filters.scene === scene }" @tap="filters.scene = scene">{{ scene || '不限' }}</button></view></view>
    <view class="filter-section"><text class="field-label">风格</text><scroll-view class="chips-scroll" scroll-x :show-scrollbar="false"><view class="chips chips--nowrap"><button v-for="style in styles" :key="style || 'all'" class="chip" :class="{ 'chip--active': filters.style === style }" @tap="filters.style = style">{{ style || '不限' }}</button></view></scroll-view></view>
    <view class="filter-section"><text class="field-label">价格上限</text><view class="price-row"><button v-for="price in [0, 200, 300, 400]" :key="price" class="chip" :class="{ 'chip--active': (filters.priceMax || 0) === price }" @tap="setPrice(price)">{{ price ? `¥${price} 内` : '不限' }}</button></view></view>
    <view class="filter-section"><text class="field-label">指定日期有空</text><picker mode="date" :value="filters.date || ''" @change="filters.date = String($event.detail.value)"><view class="date-picker">{{ filters.date || '选择日期（可选）' }}<text>›</text></view></picker></view>
    <view class="result-head"><text>找到 {{ results.length }} 位妆造师</text><view class="sort"><button v-for="sort in sortOptions" :key="sort.value" :class="{ active: filters.sort === sort.value }" @tap="filters.sort = sort.value">{{ sort.label }}</button></view></view>
    <view v-if="results.length" class="results"><ArtistCard v-for="artist in results" :key="artist.id" :artist="artist" :post="store.artistPosts(artist.id)[0]" @open="navigate('/pages/artist/index', { id: artist.id })" /></view>
    <EmptyState v-else title="暂时没有合适的妆造师" description="试着放宽价格、日期或风格条件。" action="清除筛选" @action="clearFilters" />
  </view>
</template>
<style scoped lang="scss">
.search-box { min-height: 96rpx; margin-top: 30rpx; padding: 0 24rpx; display: flex; align-items: center; gap: 16rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); }.search-box__icon { color: var(--aphro-gold); font-size: 38rpx; }.search-box__input { flex: 1; height: 96rpx; font-size: 26rpx; }
.filter-section { margin-top: 30rpx; }.chips-scroll { width: calc(100% + 40rpx); }.chips--nowrap { flex-wrap: nowrap; padding-right: 40rpx; }.price-row { display: flex; gap: 12rpx; }.date-picker { min-height: 88rpx; padding: 0 24rpx; display: flex; align-items: center; justify-content: space-between; border: 1rpx solid var(--aphro-line); border-radius: 14rpx; background: var(--aphro-paper); color: var(--aphro-muted); }
.result-head { margin: 58rpx 0 24rpx; padding-top: 28rpx; display: flex; align-items: center; justify-content: space-between; border-top: 1rpx solid var(--aphro-line); font-family: "Songti SC", STSong, serif; font-size: 29rpx; }.sort { display: flex; }.sort button { min-height: 72rpx; margin: 0; padding: 0 12rpx; background: transparent; color: var(--aphro-muted); font-size: 21rpx; }.sort button.active { color: var(--aphro-graphite); font-weight: 600; }
.results { display: flex; flex-direction: column; gap: 28rpx; padding-bottom: 40rpx; }
</style>

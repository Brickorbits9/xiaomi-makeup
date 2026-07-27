<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import ArtworkVisual from '@/components/ArtworkVisual.vue'
import ServiceRow from '@/components/ServiceRow.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'
import { shortDate } from '@/utils/format'

const store = useAphroStore()
const artistId = ref('')
const artist = computed(() => store.getArtist(artistId.value))
const posts = computed(() => store.artistPosts(artistId.value))
const services = computed(() => store.artistServices(artistId.value))
const slots = computed(() => store.artistSlots(artistId.value).slice(0, 4))
onLoad((options) => { artistId.value = typeof options?.id === 'string' ? options.id : '' })
</script>
<template>
  <view class="page artist-page">
    <AphroHeader back title="妆造师主页" eyebrow="ARTIST" />
    <template v-if="artist">
      <view class="profile-head"><view class="profile-head__avatar" :class="`profile-head__avatar--${artist.coverTone}`">{{ artist.displayName.slice(0, 1) }}</view><view class="profile-head__identity"><view><text class="profile-head__name">{{ artist.displayName }}</text><text class="profile-head__verified">✦ APHRO 认证妆造师</text></view><text class="profile-head__area">⌾ {{ artist.areaName }}</text></view></view>
      <text class="profile-bio">{{ artist.bio }}</text><view class="chips"><text v-for="skill in artist.skills" :key="skill" class="chip">{{ skill }}</text></view>
      <view class="trust"><view><text class="trust__value">{{ artist.stats.completedOrders || '新' }}</text><text class="trust__label">完成订单</text></view><view><text class="trust__value">{{ artist.stats.rating || '新入驻' }}</text><text class="trust__label">综合评分</text></view><view><text class="trust__value">{{ artist.stats.onTimeRate ? `${Math.round(artist.stats.onTimeRate * 100)}%` : '—' }}</text><text class="trust__label">准时记录</text></view></view>
      <view class="section-heading"><view><text class="eyebrow">PORTFOLIO</text><text class="section-heading__title">作品集</text></view></view>
      <view class="portfolio"><view v-for="post in posts.slice(0, 6)" :key="post.id" class="portfolio__item" @tap="navigate('/pages/gallery/detail', { id: post.id })"><ArtworkVisual :tone="post.media[0]?.tone" :src="post.media[0]?.url" :alt="post.title" height="300rpx" :label="post.tags[0]" /></view></view>
      <view class="section-heading"><view><text class="eyebrow">SERVICES</text><text class="section-heading__title">可预约服务</text></view></view>
      <view class="services surface"><ServiceRow v-for="service in services" :key="service.id" :service="service" @open="navigate('/pages/service/index', { id: service.id })" /></view>
      <view class="section-heading"><view><text class="eyebrow">AVAILABILITY</text><text class="section-heading__title">近期档期</text></view></view>
      <view v-if="slots.length" class="availability"><view v-for="slot in slots" :key="slot.id" class="availability__item"><text class="availability__date">{{ shortDate(slot.date) }}</text><text class="availability__time">{{ slot.startAt }}–{{ slot.endAt }}</text><text class="availability__state">可约</text></view></view>
      <EmptyState v-else title="近期档期暂满" description="可以稍后再看，或浏览其他妆造师。" />
      <view class="safety"><text class="safety__title">线下服务安全提示</text><text>首次交易建议选择校内公共区域或正规工作室；精确见面地点只在确认订单后沟通。</text></view>
      <view class="sticky-action"><AphroButton :disabled="!services.length" @tap="navigate('/pages/booking/index', { artistId: artist.id, serviceId: services[0]?.id })">查看档期并预约</AphroButton></view>
    </template>
    <EmptyState v-else title="妆造师主页不可用" description="该主页可能正在审核或已暂停展示。" />
  </view>
</template>
<style scoped lang="scss">
.artist-page { padding-bottom: calc(170rpx + var(--aphro-safe-bottom)); }.profile-head { padding-top: 36rpx; display: flex; align-items: center; gap: 24rpx; }.profile-head__avatar { width: 130rpx; height: 130rpx; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--aphro-stone); color: var(--aphro-paper); font-family: Didot, serif; font-size: 46rpx; }.profile-head__identity { flex: 1; min-width: 0; }.profile-head__name { font-family: "Songti SC", STSong, serif; font-size: 43rpx; }.profile-head__verified { display: block; margin-top: 7rpx; color: var(--aphro-gold); font-size: 19rpx; letter-spacing: 1rpx; }.profile-head__area { display: block; margin-top: 12rpx; color: var(--aphro-muted); font-size: 22rpx; }
.profile-bio { display: block; margin-top: 30rpx; font-size: 26rpx; line-height: 1.75; }.chips { margin-top: 22rpx; }.trust { margin-top: 38rpx; padding: 28rpx 0; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1rpx solid var(--aphro-line); border-bottom: 1rpx solid var(--aphro-line); }.trust view { text-align: center; border-right: 1rpx solid var(--aphro-line); }.trust view:last-child { border: 0; }.trust__value { display: block; font-family: serif; font-size: 32rpx; }.trust__label { display: block; margin-top: 6rpx; color: var(--aphro-muted); font-size: 20rpx; }
.portfolio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8rpx; }.portfolio__item { overflow: hidden; border-radius: 10rpx; }.services { padding: 0 24rpx; }.services :deep(.service:last-child) { border-bottom: 0; }
.availability { display: flex; flex-direction: column; border-top: 1rpx solid var(--aphro-line); }.availability__item { min-height: 104rpx; display: flex; align-items: center; gap: 18rpx; border-bottom: 1rpx solid var(--aphro-line); }.availability__date { flex: 1; font-family: "Songti SC", STSong, serif; font-size: 27rpx; }.availability__time { color: var(--aphro-muted); font-size: 23rpx; }.availability__state { color: var(--aphro-success); font-size: 21rpx; }.safety { margin-top: 54rpx; padding: 26rpx; border-left: 4rpx solid var(--aphro-gold); background: rgba(181,154,106,.08); color: var(--aphro-muted); font-size: 22rpx; }.safety__title { display: block; margin-bottom: 8rpx; color: var(--aphro-graphite); font-weight: 600; }
</style>


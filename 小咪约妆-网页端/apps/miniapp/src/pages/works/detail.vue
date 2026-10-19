<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { isRegistered } from '@/utils/authAccess'
import { registeredUiAction } from '@/utils/registeredUi'
// #ifdef H5
import BrowserShareButton from '@/components/BrowserShareButton.vue'
// #endif

import PageIntro from '@/components/PageIntro.vue'
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app'
import ContactPanel from '@/components/ContactPanel.vue'
import BookingFlow from '@/components/BookingFlow.vue'
import EmptyState from '@/components/EmptyState.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import ServiceDetails from '@/components/ServiceDetails.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { workShare } from '@/utils/share'

const store = useMakeupToolStore()
const workId = ref('')
const showServices = ref(false)
const imageFailed = ref(false)
const work = computed(() => store.getPublicWork(workId.value))
const artist = computed(() => work.value ? store.getPublicArtist(work.value.artistId) : undefined)
onLoad((query) => { workId.value = String(query?.id || '') })
onShareAppMessage(() => work.value ? workShare(work.value.id, work.value.title) : { title: '小咪约妆', path: '/pages/home/index' })
onShareTimeline(() => ({ title: work.value ? `${work.value.title}｜小咪约妆` : '小咪约妆' }))
function goWorks() { uni.switchTab({ url: '/pages/works/index' }) }
</script>

<template>
  <view class="page detail-page"><MakeupToolHeader back title="作品详情"/>
    <BrandLoading v-if="store.loading" label="正在准备作品" /><EmptyState v-else-if="store.loadError" title="内容暂未加载" :description="store.loadError" action="重新加载" @action="registeredUiAction(store.loadPublicCatalog, $event)"/><template v-else-if="work && artist">
      <view class="hero-media"><CloudImage v-if="!imageFailed" class="hero-image" :src="work.image" mode="aspectFill" :aria-label="work.title" @error="imageFailed = true"/><view v-else class="hero-error"><XiamiIcon name="image" tone="muted" :size="30"/><text>作品图片暂未加载</text><button @tap="registeredUiAction(() => { imageFailed = false })">重试图片</button></view></view>
      <view class="work-heading"><view class="tags"><text>{{ work.style }} / {{ work.scene }}</text><text v-if="work.isDemo" class="demo-badge">演示作品</text></view><PageIntro kicker="MAKEUP LOOK" :title="work.title" compact /><view class="price-favorite"><text class="price">{{ work.referencePrice > 0 ? `参考 ¥${work.referencePrice}` : '费用待确认' }}</text><button class="favorite" :class="{ 'favorite--active': store.isFavorite(work.id) }" @tap="registeredUiAction(() => { store.toggleFavorite(work!.id) })"><XiamiIcon name="heart" :size="18"/><text>{{ store.isFavorite(work.id) ? '已收藏' : '收藏' }} · {{ store.favoriteCount(work) }}</text></button></view></view>
      <!-- #ifdef H5 -->
      <BrowserShareButton :title="workShare(work.id, work.title).title" :path="workShare(work.id, work.title).path" />
      <!-- #endif -->
      <text class="description">{{ work.description }}</text><view class="facts"><text>{{ store.areaName(work.areaId) }}</text><text v-if="work.tags.length">{{ work.tags.join(' / ') }}</text><text>参考费用，以双方确认为准</text></view>
      <button class="artist-link" @tap="registeredUiAction(() => { navigate('/pages/artist/index', { id: artist!.id }) })"><CloudImage :src="artist.avatar" mode="aspectFill"/><view><text>{{ artist.displayName }}</text><text>服务与更多作品</text></view><XiamiIcon name="chevron-right" :size="18"/></button>
      <button v-if="artist.services.length" class="services-toggle" @tap="registeredUiAction(() => { showServices = !showServices })"><text>服务与参考价</text><XiamiIcon :name="showServices ? 'close' : 'chevron-down'" :size="18"/></button><view v-if="showServices" class="related-services"><text class="field-help">本作品对应的服务项目与档期，请联系化妆师确认。</text><ServiceDetails v-for="service in artist.services" :key="service.id" :service="service"/></view>
      <ContactPanel :contact="artist.publicContact"/><BookingFlow :active="2"/><view class="booking-entry"><text>聊好了，回来预约</text><text>{{ artist.publicContact?.wechatId || artist.publicContact?.phone ? '选择时间，等待化妆师确认。' : '化妆师暂未开放联络方式，请等待资料补充后预约。' }}</text><MakeupToolButton :disabled="isRegistered() && (!artist.publicContact?.wechatId && !artist.publicContact?.phone)" @tap="registeredUiAction(() => { navigate('/pages/booking/create', { artistId: artist!.id }) })">回来预约</MakeupToolButton></view><button class="report" @tap="registeredUiAction(() => { navigate('/pages/feedback/index', { type: 'WORK', id: work!.id }) })">举报此作品</button>
    </template><EmptyState v-else title="作品不可查看" description="作品可能仍在审核、已被隐藏，或发布者资料暂不可用。" action="返回作品页" @action="goWorks"/>
  </view>
</template>

<style scoped lang="scss">
.detail-page { padding-bottom: calc(64rpx + var(--makeup-safe-bottom)); }
.hero-media { position: relative; width: 100%; padding-top: 100%; border-radius: 8px; overflow: hidden; background: #EDE4E2; }
.hero-image { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hero-error { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--makeup-secondary); font-size: 15px; }
.hero-error button { margin: 0; padding: 8px 16px; background: var(--makeup-card); color: var(--makeup-primary); font-size: 15px; }
.work-heading { padding: 28rpx 0 18rpx; }
.tags { display: flex; align-items: center; gap: 12rpx; color: var(--makeup-primary); font-size: 13px; }
.title { display: block; margin-top: 12rpx; font-size: 21px; font-weight: 700; line-height: 1.4; }
.price-favorite { display: flex; justify-content: space-between; align-items: center; gap: 18rpx; margin-top: 14rpx; }
.price { color: var(--makeup-primary); font-size: 15px; }
.favorite { min-height: 88rpx; margin: 0; padding: 0 16rpx; display: flex; align-items: center; gap: 10rpx; border: 1rpx solid var(--makeup-border); border-radius: 12rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
.favorite--active { background: var(--makeup-soft); color: var(--makeup-primary); border-color: var(--makeup-primary); }
.description { display: block; font-size: 15px; color: var(--makeup-text); line-height: 1.7; }
.facts { display: flex; flex-wrap: wrap; gap: 8rpx 20rpx; margin: 20rpx 0 28rpx; color: var(--makeup-secondary); font-size: 13px; }
.artist-link { width: 100%; min-height: 132rpx; margin: 0; padding: 22rpx 0; display: flex; align-items: center; gap: 18rpx; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); background: transparent; color: var(--makeup-text); text-align: left; }
.artist-link image { width: 80rpx; height: 88rpx; border-radius: 8rpx; }
.artist-link view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.artist-link view text:first-child { font-size: 15px; font-weight: 700; }
.artist-link view text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.services-toggle { width: 100%; min-height: 96rpx; margin: 0 0 18rpx; padding: 0; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; background: transparent; color: var(--makeup-primary); font-size: 15px; text-align: left; }
.related-services { margin-bottom: 24rpx; padding: 20rpx 24rpx; background: var(--makeup-card); border-radius: 12rpx; }
.related-services :deep(.service-details) { border-bottom: 1rpx solid var(--makeup-border); }
.related-services :deep(.service-details:last-child) { border-bottom: 0; }
.booking-entry { padding: 20rpx 0 0; }
.booking-entry > text { display: block; }
.booking-entry > text:first-child { font-size: 16px; font-weight: 700; }
.booking-entry > text:nth-child(2) { margin: 8rpx 0 22rpx; font-size: 15px; color: var(--makeup-secondary); }
.report { min-height: 88rpx; margin: 26rpx auto 0; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
</style>

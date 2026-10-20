<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { isRegistered } from '@/utils/authAccess'
import { registeredUiAction } from '@/utils/registeredUi'
// #ifdef H5
import BrowserShareButton from '@/components/BrowserShareButton.vue'
// #endif

import PageIntro from '@/components/PageIntro.vue'
import { computed, nextTick, ref } from 'vue'
import { useAccountDraftReset } from '@/utils/accountDraft'
import { readConfirmedDemand, type ConfirmedDemandHandoff } from '@/utils/demandHandoff'
import ConfirmedDemand from '@/components/ConfirmedDemand.vue'
import ServiceFeeBreakdown from '@/components/ServiceFeeBreakdown.vue'
import { createServiceFeeEstimate } from '@makeup-tool/validation'
import { onLoad, onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app'
import ArtworkCard from '@/components/ArtworkCard.vue'
import BookingFlow from '@/components/BookingFlow.vue'
import ContactPanel from '@/components/ContactPanel.vue'
import EmptyState from '@/components/EmptyState.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import ServiceDetails from '@/components/ServiceDetails.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { artistShare } from '@/utils/share'
import { serviceGenderScopeLabel, genderMatchExplanation } from '@/utils/genderPresentation'

const store = useMakeupToolStore()
const artistId = ref('')
const tab = ref<'works' | 'services'>('works')
const showBio = ref(false)
const demandToken = ref('')
const handoff = ref<ConfirmedDemandHandoff>()
const selectedServiceId = ref('')
const artist = computed(() => store.getPublicArtist(artistId.value))
const works = computed(() => store.artistWorks(artistId.value))
const selectedService = computed(() => artist.value?.services.find((item) => item.id === selectedServiceId.value) || artist.value?.services[0])
const feeEstimate = computed(() => selectedService.value ? createServiceFeeEstimate(selectedService.value, handoff.value?.selection.people || handoff.value?.demand.people || 1) : null)
useAccountDraftReset(() => store.account, () =>
{
  handoff.value = undefined
  demandToken.value = ''
  selectedServiceId.value = ''
})
onLoad((query) =>
{
  artistId.value = String(query?.id || '')
  demandToken.value = String(query?.demandToken || '')
  handoff.value = readConfirmedDemand(demandToken.value, { id: store.account?.id || '', role: store.account?.role || '', generation: store.getSessionGeneration() }, artistId.value)
  selectedServiceId.value = handoff.value?.selection.serviceId || String(query?.serviceId || '')
  if (handoff.value) tab.value = 'services'
})
async function showContact()
{
  tab.value = 'services'
  await nextTick()
  uni.pageScrollTo({ selector: '#artist-contact', duration: 250 })
}
function bookService()
{
  navigate('/pages/booking/create', { artistId: artistId.value, serviceId: selectedService.value?.id, demandToken: handoff.value ? demandToken.value : undefined })
}
onShareAppMessage(() => artist.value ? artistShare(artist.value.id, artist.value.displayName) : { title: '小咪约妆', path: '/pages/home/index' })
onShareTimeline(() => ({ title: artist.value ? `${artist.value.displayName}｜小咪约妆` : '小咪约妆' }))
function goHome() { uni.switchTab({ url: '/pages/home/index' }) }
</script>

<template>
  <view class="page artist-page">
    <MakeupToolHeader back title="化妆师主页" />
    <BrandLoading v-if="store.loading" label="正在准备化妆师资料" /><EmptyState v-else-if="store.loadError" title="内容暂未加载" :description="store.loadError" action="重新加载" @action="registeredUiAction(store.loadPublicCatalog, $event)"/><template v-else-if="artist">
      <view class="artist-identity"><CloudImage :src="artist.avatar" mode="aspectFill"/><view><PageIntro kicker="MAKEUP ARTIST" :title="artist.displayName" compact /><text v-if="artist.isDemo" class="demo-badge">演示资料</text><text class="profile-card__areas">{{ artist.areaIds.map(store.areaName).join(' / ') }}</text><view class="tags"><text v-for="style in artist.styles" :key="style">{{ style }}</text></view></view></view>
      <!-- #ifdef H5 -->
      <BrowserShareButton :title="artistShare(artist.id, artist.displayName).title" :path="artistShare(artist.id, artist.displayName).path" />
      <!-- #endif -->
      <ConfirmedDemand v-if="handoff" :demand="handoff.demand" :area-name="store.areaName(handoff.demand.areaId)" />
      <view v-if="selectedService" class="quick-service"><text class="quick-service__label">{{ handoff ? '匹配到的服务' : '服务参考' }}</text><text class="quick-service__name">{{ selectedService.name }}</text><view class="quick-service__facts"><text>{{ selectedService.referencePrice > 0 ? `¥${selectedService.referencePrice} / ${selectedService.priceUnit}` : '费用待双方确认' }}</text><text>{{ selectedService.durationMinutes ? `单人参考 ${selectedService.durationMinutes} 分钟` : '服务时长待确认' }}</text></view><ServiceFeeBreakdown :estimate="feeEstimate" compact /></view>
      <view class="quick-actions"><MakeupToolButton variant="secondary" @tap="registeredUiAction(showContact, $event)">查看联络方式</MakeupToolButton><MakeupToolButton :disabled="isRegistered() && (!artist.publicContact?.wechatId && !artist.publicContact?.phone)" @tap="registeredUiAction(bookService, $event)">聊好后预约</MakeupToolButton></view>
      <button class="bio-toggle" @tap="registeredUiAction(() => { showBio = !showBio })"><text>{{ showBio ? '收起个人介绍' : '了解这位化妆师' }}</text><XiamiIcon :name="showBio ? 'close' : 'chevron-down'" :size="16"/></button><view v-if="showBio" class="artist-bio"><text>{{ artist.bio }}</text><text>服务场景：{{ artist.scenes.length ? artist.scenes.join(' / ') : '待确认' }}</text></view>
      <view class="service-scope"><text>接约范围：{{ serviceGenderScopeLabel(artist) }}</text><text>{{ genderMatchExplanation(store.account?.personalProfile?.gender, artist) }}</text></view>
      <view class="segment-tabs"><button :class="{ active: tab === 'works' }" @tap="registeredUiAction(() => { tab = 'works' })">作品画册 · {{ works.length }}</button><button :class="{ active: tab === 'services' }" @tap="registeredUiAction(() => { tab = 'services' })">服务与预约</button></view>
      <template v-if="tab === 'works'"><view v-if="works.length" class="work-grid"><ArtworkCard v-for="work in works" :key="work.id" :work="work" :artist="artist" :area-name="store.areaName(work.areaId)" :favorite="store.isFavorite(work.id)" :favorite-count="store.favoriteCount(work)" @favorite="registeredUiAction(() => { store.toggleFavorite(work.id) })" @open="registeredUiAction(() => { navigate('/pages/works/detail', { id: work.id }) })" /></view><EmptyState v-else title="暂无公开作品" description="审核通过的作品会显示在这里。"/><button class="continue-button" @tap="registeredUiAction(() => { tab = 'services' })"><text>查看服务与联络</text><XiamiIcon name="arrow-right" :size="18"/></button></template>
      <template v-else><view class="section-heading"><text class="section-heading__title">服务与参考价格</text></view><view v-if="artist.services.length" class="services surface"><view v-for="service in artist.services" :key="service.id"><ServiceDetails :service="service"/><button class="service-choice" :class="{ selected: selectedService?.id === service.id }" @tap="registeredUiAction(() => { selectedServiceId = service.id })">{{ selectedService?.id === service.id ? '已选择此项目' : '选择此项目预约' }}</button></view></view><EmptyState v-else title="服务项目待补充" description="具体服务内容与费用请联系化妆师确认。"/><text v-if="artist.serviceNotes" class="service-note">{{ artist.serviceNotes }}</text><view class="confirmation-note">参考费用可能因人数、造型和上门距离调整。请确认包含项目、最终费用、时间地点与取消规则后再预约。</view><view id="artist-contact"><ContactPanel :contact="artist.publicContact"/></view><BookingFlow :active="2"/><view class="booking-entry"><text>聊好了，回来预约</text><text>{{ artist.publicContact?.wechatId || artist.publicContact?.phone ? '选择时间，等待化妆师确认。' : '化妆师暂未开放联络方式，请等待资料补充后预约。' }}</text><MakeupToolButton :disabled="isRegistered() && (!artist.publicContact?.wechatId && !artist.publicContact?.phone)" @tap="registeredUiAction(bookService, $event)">回来预约</MakeupToolButton></view></template>
      <button class="report" @tap="registeredUiAction(() => { navigate('/pages/feedback/index', { type: 'ARTIST', id: artist!.id }) })">举报此资料</button>
    </template><EmptyState v-else title="资料不可查看" description="该资料可能仍在审核、已被停用或不存在。" action="返回首页" @action="goHome"/>
  </view>
</template>

<style scoped lang="scss">
.quick-service { padding: 20rpx 0; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); }
.quick-service > text { display: block; }
.quick-service__label { color: var(--makeup-secondary); font-size: 12px; }
.quick-service__name { margin-top: 6rpx; font-size: 17px; font-weight: 700; }
.quick-service__facts { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10rpx; margin-top: 8rpx; color: var(--makeup-primary); font-size: 14px; }
.quick-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin: 20rpx 0; }
.service-choice { min-height: 44px; margin: 0 0 16rpx; padding: 8rpx 0; background: transparent; color: var(--makeup-primary); font-size: 14px; text-align: left; }
.service-choice.selected { font-weight: 700; }
.artist-page { padding-bottom: calc(64rpx + var(--makeup-safe-bottom)); }
.artist-identity { display: flex; gap: 28rpx; align-items: center; padding: 30rpx 0 20rpx; }
.artist-identity > image { width: 158rpx; height: 192rpx; border-radius: 8rpx; flex: none; }
.artist-identity > view { flex: 1; min-width: 0; }
.identity-kicker { color: var(--makeup-primary); font-size: 12px; letter-spacing: 3rpx; }
.name-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10rpx; margin-top: 10rpx; }
.name-row > text:first-child { font-size: 19px; font-weight: 700; }
.profile-card__areas { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 13px; }
.tags { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.tags > text { font-size: 13px; color: var(--makeup-secondary); }
.tags > text + text::before { content: ' / '; color: var(--makeup-border); }
.bio-toggle { width: 100%; min-height: 88rpx; display: flex; justify-content: space-between; align-items: center; margin: 0; padding: 0; background: transparent; color: var(--makeup-secondary); border-bottom: 1rpx solid var(--makeup-border); font-size: 15px; text-align: left; }
.artist-bio { display: flex; flex-direction: column; gap: 12rpx; padding: 22rpx 0; font-size: 15px; color: var(--makeup-secondary); line-height: 1.65; }
.work-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22rpx 18rpx; }
.continue-button { width: 100%; min-height: 96rpx; margin: 28rpx 0 0; padding: 20rpx 24rpx; display: flex; justify-content: space-between; align-items: center; gap: 16rpx; border: 1rpx solid var(--makeup-border); border-radius: 12rpx; background: var(--makeup-card); color: var(--makeup-primary); text-align: left; font-size: 15px; }
.service-scope { display: flex; flex-direction: column; gap: 8rpx; padding: 22rpx 0; border-bottom: 1rpx solid var(--makeup-border); font-size: 15px; }
.service-scope > text:first-child { color: var(--makeup-primary); font-weight: 650; }
.service-scope > text:last-child { color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.services { padding: 0 24rpx; }
.services :deep(.service-details) { border-bottom: 1rpx solid var(--makeup-border); }
.services :deep(.service-details:last-child) { border-bottom: 0; }
.service-note { display: block; margin: 18rpx 0; color: var(--makeup-secondary); font-size: 15px; }
.confirmation-note { margin: 24rpx 0; padding: 0 0 0 20rpx; border-left: 3rpx solid var(--makeup-primary); font-size: 13px; color: var(--makeup-secondary); }
.booking-entry { padding: 20rpx 0 0; }
.booking-entry > text { display: block; }
.booking-entry > text:first-child { font-size: 16px; font-weight: 700; }
.booking-entry > text:nth-child(2) { margin: 10rpx 0 22rpx; color: var(--makeup-secondary); font-size: 15px; }
.report { min-height: 88rpx; margin: 28rpx auto 0; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
</style>

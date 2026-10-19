<script setup lang="ts">
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import { onMounted, onUnmounted, ref } from 'vue'
import { onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaPicker from '@/components/CampusAreaPicker.vue'
import HomePosters from '@/components/HomePosters.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { homePosters, type HomePosterAction } from '@/data/homePosters'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate, switchTab } from '@/utils/navigation'
import { defaultShare } from '@/utils/share'

const store = useMakeupToolStore()
const pageRoot = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
const query = ref('')
const areaPicker = ref<InstanceType<typeof CampusAreaPicker>>()
const categories = [
  { name: '日常妆', icon: 'brush' },
  { name: '约会妆', icon: 'heart' },
  { name: '写真妆', icon: 'sparkle' },
  { name: '舞台妆', icon: 'image' },
]

onShow(() => { store.setPortalRole('consumer'); if (store.loadError) void store.loadPublicCatalog() })
onShareAppMessage(() => defaultShare)
onShareTimeline(() => ({ title: defaultShare.title }))

function openCampus() { navigate('/pages/campus/index') }
function chooseArea() { areaPicker.value?.open() }
function discover(filters: { query?: string; style?: string; viewMode?: 'artists' | 'works' } = {}) {
  store.setDiscoveryPreset({ areaId: store.activeAreaId, query: filters.query ?? '', style: filters.style ?? '', scene: '', priceMin: undefined, priceMax: undefined, viewMode: filters.viewMode ?? 'works' })
  switchTab('/pages/works/index')
}
function openPoster(action: HomePosterAction) {
  if (action.type === 'match') { navigate('/pages/match/index'); return }
  if (action.type === 'discover') { discover({ viewMode: action.mode ?? 'works', style: action.style }); return }
  navigate('/pages/campaign/index' + (action.campaignId ? '?id=' + encodeURIComponent(action.campaignId) : ''))
}
function activatePageButton(event: KeyboardEvent) {
  // #ifdef H5
  if (event.defaultPrevented || event.repeat || !['Enter', ' '].includes(event.key) || !(event.target instanceof HTMLElement)) return
  const button = event.target.closest<HTMLElement>('uni-button[tabindex="0"]')
  const page = pageRoot.value instanceof HTMLElement ? pageRoot.value : pageRoot.value?.$el
  if (!(page instanceof HTMLElement) || !button || !page.contains(button) || !button.getClientRects().length || getComputedStyle(button).visibility === 'hidden' || button.hasAttribute('disabled')) return
  event.preventDefault()
  event.stopPropagation()
  button.click()
  // #endif
}
onMounted(() => {
  // #ifdef H5
  document.addEventListener('keydown', activatePageButton)
  // #endif
})
onUnmounted(() => {
  // #ifdef H5
  document.removeEventListener('keydown', activatePageButton)
  // #endif
})
</script>

<template>
  <view class="page page--tab home-page" ref="pageRoot">
    <MakeupToolHeader :area="store.activeArea?.shortName" @area="registeredUiAction(chooseArea, $event)" />
    <CampusAreaPicker ref="areaPicker" hide-trigger :areas="store.config.areas" :model-value="store.activeAreaId" @select="registeredUiAction(store.setActiveArea, $event)" />
    <view class="home-content">
      <HomePosters :items="homePosters" @open="registeredUiAction(openPoster, $event)" />
      <BrandLoading v-if="store.loading && !store.catalogLoaded" variant="inline" label="正在准备妆造内容" />

      <view class="home-brand">
        <image class="home-brand__image" src="/static/home/xiami-cat-hero.png" mode="aspectFit" aria-label="小猫与化妆刷，玫瑰粉简笔画主视觉" />
        <view class="home-brand__copy">
          <image class="home-brand__wordmark" src="/static/brand/wordmark-en.png" mode="aspectFit" aria-label="Milow Make-Up" />
          <text class="home-brand__name" role="heading" aria-level="1">小咪约妆</text>
        </view>
      </view>

      <view class="campus-banner">
        <text class="campus-banner__kicker">{{ store.activeArea?.name }} · 开放试点</text>
        <text class="campus-banner__title">校园内妆造预约服务一站式平台</text>
        <button class="campus-banner__link" @tap="openCampus"><text>校园约妆与透明化妆间计划</text><XiamiIcon name="arrow-right" :size="18" /></button>
      </view>

      <view class="search surface" role="search">
        <XiamiIcon name="search" :size="20" />
        <RegisteredInputGuard class="search-field" kind="input"><input :disabled="!isRegistered()" v-model="query" aria-label="妆容、场景或风格" maxlength="60" confirm-type="search" placeholder="妆容、场景或风格" @confirm="registeredUiAction(() => { discover({ query }) })" /></RegisteredInputGuard>
        <button tabindex="0" role="button" class="search-submit" @tap="registeredUiAction(() => { discover({ query }) })">搜索</button>
      </view>

      <view class="home-actions" role="group" aria-label="妆造快捷入口">
        <button tabindex="0" role="button" class="home-action home-action--primary" @tap="registeredUiAction(() => { navigate('/pages/style/index') })">
          <view class="home-action__top"><XiamiIcon name="sparkle" tone="white" :size="30" /><XiamiIcon name="arrow-right" tone="white" :size="18" /></view>
          <text class="home-action__title">自拍找妆造</text>
          <text class="home-action__hint">自拍推荐风格</text>
        </button>
        <button tabindex="0" role="button" class="home-action home-action--match" @tap="registeredUiAction(() => { navigate('/pages/match/index') })">
          <view class="home-action__top"><XiamiIcon name="edit" :size="30" /><XiamiIcon name="arrow-right" :size="18" /></view>
          <text class="home-action__title">需求匹配</text>
          <text class="home-action__hint">按想法与预算</text>
        </button>
        <button tabindex="0" role="button" class="home-action home-action--browse" @tap="registeredUiAction(() => { discover({ viewMode: 'artists' }) })">
          <view class="home-action__top"><XiamiIcon name="brush" :size="30" /><XiamiIcon name="chevron-right" tone="muted" :size="18" /></view>
          <text class="home-action__title">找化妆师</text>
        </button>
        <button tabindex="0" role="button" class="home-action home-action--browse" @tap="registeredUiAction(() => { discover({ viewMode: 'works' }) })">
          <view class="home-action__top"><XiamiIcon name="image" :size="30" /><XiamiIcon name="chevron-right" tone="muted" :size="18" /></view>
          <text class="home-action__title">看作品</text>
        </button>
      </view>

      <view class="home-categories">
        <view class="home-section-heading"><text class="home-section-heading__kicker">BY OCCASION</text><text role="heading" aria-level="2">妆容分类</text></view>
        <view class="category-grid">
          <button tabindex="0" role="button" v-for="category in categories" :key="category.name" class="category" @tap="registeredUiAction(() => { discover({ style: category.name }) })"><view class="category__icon"><XiamiIcon :name="category.icon" :size="26" /></view><text>{{ category.name }}</text></button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-content { padding-top: 16rpx; }
.home-page { padding-bottom: calc(148rpx + var(--makeup-safe-bottom)); }
.home-brand { margin-top: 40rpx; padding: 28rpx 0 24rpx; border-top: 1px solid var(--makeup-border); display: flex; align-items: center; justify-content: center; gap: 24rpx; }
.home-brand__image { width: 208rpx; height: 208rpx; flex: none; }
.home-brand__copy { display: flex; flex-direction: column; align-items: flex-start; gap: 12rpx; }
.home-brand__wordmark { width: 140px; height: 20px; }
.home-brand__name { color: var(--makeup-text); font-size: 14px; line-height: 1.5; letter-spacing: 3px; }
.campus-banner { padding: 0 0 24rpx; margin-bottom: 24rpx; border-bottom: 1px solid var(--makeup-border); }
.campus-banner__kicker { display: block; color: var(--makeup-primary); font-size: 12px; line-height: 1.6; }
.campus-banner__title { display: block; margin-top: 8rpx; color: var(--makeup-text); font-size: 16px; line-height: 1.65; font-weight: 600; }
.campus-banner__link { width: 100%; min-height: 44px; margin: 4rpx 0 0; padding: 8rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; line-height: 1.5; text-align: left; }
.search { min-height: 52px; padding: 4rpx 8rpx 4rpx 24rpx; display: flex; align-items: center; gap: 16rpx; }
.search-field { flex: 1; min-width: 0; }
.search input { width: 100%; flex: 1; min-width: 0; color: var(--makeup-text); font-size: 16px; }
.search-submit { flex: none; min-width: 44px; margin: 0 0 0 auto; padding: 12rpx 16rpx; background: transparent; color: var(--makeup-primary); font-size: 15px; font-weight: 600; }
.home-actions { margin-top: 24rpx; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20rpx; }
.home-action { width: 100%; min-width: 0; min-height: 118px !important; margin: 0; padding: 24rpx 28rpx; display: flex; flex-direction: column; align-items: stretch; border: 1px solid var(--makeup-border); border-radius: 12px; background: var(--makeup-card); color: var(--makeup-text); text-align: left; line-height: 1.5; transition: transform .15s ease, background-color .15s ease; }
.home-action__top { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; margin-bottom: 16rpx; }
.home-action__title { display: block; font-size: 17px; font-weight: 600; line-height: 1.5; }
.home-action__hint { display: block; margin-top: 4rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.5; }
.home-action--primary { border-color: var(--makeup-primary); background: var(--makeup-primary); color: var(--makeup-card); }
.home-action--primary .home-action__hint { color: var(--makeup-card); }
.home-action--browse { min-height: 96px !important; }
.home-action:active { transform: scale(.98); background: var(--makeup-soft); }
.home-action--primary:active { background: #984B63; }
.home-categories { margin-top: 40rpx; padding-top: 28rpx; border-top: 1px solid var(--makeup-border); }
.home-section-heading { margin-bottom: 16rpx; display: flex; flex-direction: column; gap: 6rpx; }
.home-section-heading > text { font-size: 17px; font-weight: 600; line-height: 1.5; }
.home-section-heading .home-section-heading__kicker { color: var(--makeup-primary); font-size: 10px; font-weight: 500; letter-spacing: 1.4px; }
.category-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8rpx; }
.category { width: 100%; min-width: 0; min-height: 88px !important; margin: 0; padding: 12rpx 0; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 12rpx; border-radius: 8px; background: transparent; color: var(--makeup-text); line-height: 1.5; }
.category__icon { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: var(--makeup-card); }
.category > text { font-size: 15px; white-space: nowrap; }
.category:active { background: var(--makeup-soft); }
@media (max-width: 340px) { .home-brand { gap: 12rpx; } .home-brand__image { width: 184rpx; height: 184rpx; } .home-brand__wordmark { width: 120px; height: 17px; } .home-actions { gap: 16rpx; } .home-action { padding-right: 24rpx; padding-left: 24rpx; } .home-action__title { font-size: 16px; } .search { gap: 12rpx; padding-left: 18rpx; } }
@media (max-height: 740px) { .home-brand { margin-top: 28rpx; padding-top: 20rpx; padding-bottom: 16rpx; } .home-brand__image { width: 176rpx; height: 176rpx; } }
@media (prefers-reduced-motion: reduce) { .home-action { transition: none; } .home-action:active { transform: none; } }
</style>

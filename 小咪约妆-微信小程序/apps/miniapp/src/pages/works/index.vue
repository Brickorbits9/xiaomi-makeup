<script setup lang="ts">
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import type { ArtistProfile } from '@makeup-tool/contracts'
import ArtistCard from '@/components/ArtistCard.vue'
import ArtworkCard from '@/components/ArtworkCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaOptions from '@/components/CampusAreaOptions.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { defaultShare } from '@/utils/share'

const store = useMakeupToolStore()
const pageRoot = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
const viewMode = ref<'artists' | 'works'>('works')
const filters = reactive({ query: '', areaId: store.activeAreaId, style: '', scene: '', priceMin: undefined as number | undefined, priceMax: undefined as number | undefined })
const filterOpen = ref(false)
const sortIndex = ref(0)
const sortOptions = ['默认排序', '参考起价从低到高']
const onSiteOnly = ref(false)
const draftFilters = reactive({ areaId: store.activeAreaId, style: '', scene: '', priceMin: undefined as number | undefined, priceMax: undefined as number | undefined, onSiteOnly: false, sortIndex: 0 })
const comparisonIds = ref<string[]>([])
const comparing = ref(false)
const budgetRanges = computed(() => store.config.priceRanges.filter((range) => range.min !== undefined || range.max !== undefined))
const results = computed(() => store.filteredWorks(filters))
const artists = computed(() => {
  const query = filters.query.trim().toLowerCase()
  const items = store.publicArtists.filter((artist) => {
    const prices = artist.services.length ? artist.services.map((service) => service.referencePrice) : [artist.referencePrice]
    return (!filters.areaId || artist.areaIds.includes(filters.areaId))
      && (!filters.style || artist.styles.includes(filters.style))
      && (!filters.scene || artist.scenes.includes(filters.scene))
      && (!query || [artist.displayName, artist.bio, ...artist.styles, ...artist.scenes, ...artist.services.flatMap((service) => [service.name, service.description])].join(' ').toLowerCase().includes(query))
      && (filters.priceMin === undefined && filters.priceMax === undefined || prices.some((price) => price > 0 && (filters.priceMin === undefined || price >= filters.priceMin) && (filters.priceMax === undefined || price <= filters.priceMax)))
      && (!onSiteOnly.value || artist.services.some((service) => service.supportsOnSite === true))
  })
  return sortIndex.value === 1 ? [...items].sort((a, b) => (a.referencePrice > 0 ? a.referencePrice : Infinity) - (b.referencePrice > 0 ? b.referencePrice : Infinity)) : items
})
const selectedArtists = computed(() => comparisonIds.value.flatMap((id) => { const artist = store.getPublicArtist(id); return artist ? [artist] : [] }))
const resultCount = computed(() => viewMode.value === 'artists' ? artists.value.length : results.value.length)
const hasBudget = computed(() => filters.priceMin !== undefined || filters.priceMax !== undefined)
const activeFilterCount = computed(() => Number(Boolean(filters.areaId)) + Number(Boolean(filters.style)) + Number(Boolean(filters.scene)) + Number(hasBudget.value) + (viewMode.value === 'artists' ? Number(onSiteOnly.value) + Number(sortIndex.value !== 0) : 0))
const filterSummary = computed(() => {
  const parts = [filters.areaId ? store.areaName(filters.areaId) : '全部地区']
  if (filters.style) parts.push(filters.style)
  if (filters.scene) parts.push(filters.scene)
  if (hasBudget.value) parts.push(budgetLabel(filters.priceMin, filters.priceMax))
  if (viewMode.value === 'artists' && onSiteOnly.value) parts.push('可上门')
  if (viewMode.value === 'artists' && sortIndex.value !== 0) parts.push('起价升序')
  return parts.length === 1 ? `${parts[0]} · 其他不限` : parts.join(' · ')
})

onLoad((query) => {
  if (typeof query?.style === 'string') filters.style = query.style
  if (typeof query?.area === 'string') filters.areaId = query.area
  if (typeof query?.query === 'string') filters.query = query.query
  if (query?.viewMode === 'artists') viewMode.value = 'artists'
})
onShow(() => {
  const preset = store.consumeDiscoveryPreset()
  if (Object.keys(preset).length) resetFilters()
  if (preset.viewMode) viewMode.value = preset.viewMode
  if (preset.query !== undefined) filters.query = preset.query
  if (preset.areaId !== undefined) filters.areaId = preset.areaId
  if (preset.style !== undefined) filters.style = preset.style
  if (preset.scene !== undefined) filters.scene = preset.scene
  if ('priceMin' in preset) filters.priceMin = preset.priceMin
  if ('priceMax' in preset) filters.priceMax = preset.priceMax
  if (store.loadError) void store.loadPublicCatalog()
})
onShareAppMessage(() => defaultShare)
onShareTimeline(() => ({ title: '小咪约妆｜发现作品与化妆师' }))
function budgetLabel(min?: number, max?: number) {
  const range = store.config.priceRanges.find((item) => item.min === min && item.max === max)
  if (range) return range.label
  if (min !== undefined && max !== undefined) return `¥${min}–${max}`
  if (min !== undefined) return `¥${min} 以上`
  if (max !== undefined) return `¥${max} 以下`
  return '不限预算'
}
function resetFilters() {
  Object.assign(filters, { query: '', areaId: '', style: '', scene: '', priceMin: undefined, priceMax: undefined })
  sortIndex.value = 0
  onSiteOnly.value = false
  filterOpen.value = false
}
function openFilters() {
  if (filterOpen.value) return
  Object.assign(draftFilters, { areaId: filters.areaId, style: filters.style, scene: filters.scene, priceMin: filters.priceMin, priceMax: filters.priceMax, onSiteOnly: onSiteOnly.value, sortIndex: sortIndex.value })
  filterOpen.value = true
}
function resetDraft() { Object.assign(draftFilters, { areaId: '', style: '', scene: '', priceMin: undefined, priceMax: undefined, onSiteOnly: false, sortIndex: 0 }) }
function cancelFilters() { filterOpen.value = false }
function applyFilters() {
  Object.assign(filters, { areaId: draftFilters.areaId, style: draftFilters.style, scene: draftFilters.scene, priceMin: draftFilters.priceMin, priceMax: draftFilters.priceMax })
  onSiteOnly.value = draftFilters.onSiteOnly
  sortIndex.value = draftFilters.sortIndex
  filterOpen.value = false
  void nextTick(() => uni.pageScrollTo({ selector: '#discovery-search', duration: 180 }))
}
function setDraftBudget(min?: number, max?: number) { draftFilters.priceMin = min; draftFilters.priceMax = max }
function isDraftBudget(min?: number, max?: number) { return draftFilters.priceMin === min && draftFilters.priceMax === max }
function toggleComparison(id: string) {
  if (comparisonIds.value.includes(id)) { comparisonIds.value = comparisonIds.value.filter((item) => item !== id); return }
  if (selectedArtists.value.length >= 3) { uni.showToast({ title: '最多对比 3 位化妆师', icon: 'none' }); return }
  comparisonIds.value.push(id)
}
function showComparison() {
  if (selectedArtists.value.length < 2) { uni.showToast({ title: '请先选择至少 2 位化妆师', icon: 'none' }); return }
  comparing.value = true
}
function durationSummary(artist: ArtistProfile) { const durations = [...new Set(artist.services.map((service) => service.durationMinutes).filter((value): value is number => Boolean(value)))]; return durations.length ? `${durations.join(' / ')} 分钟（按项目）` : '待确认' }
function onSiteSummary(artist: ArtistProfile) { return artist.services.some((service) => service.supportsOnSite === true) ? '有可上门项目' : artist.services.length && artist.services.every((service) => service.supportsOnSite === false) ? '不提供上门' : '待确认' }
function activatePageButton(event: KeyboardEvent) {
  // #ifdef H5
  if (event.key === 'Escape' && (comparing.value || filterOpen.value)) { comparing.value = false; cancelFilters(); event.preventDefault(); return }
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
  <view class="page page--tab discover-page" ref="pageRoot" :class="{ 'discover-page--selected': viewMode === 'artists' && selectedArtists.length }">
    <MakeupToolHeader title="发现" />
    <PageIntro kicker="MAKEUP JOURNAL" title="妆造画册" icon="image" /><view class="discovery-heading"><view class="mode-switch" role="tablist" aria-label="浏览类型"><button tabindex="0" role="tab" :aria-selected="viewMode === 'works'" :class="{ active: viewMode === 'works' }" @tap="registeredUiAction(() => { viewMode = 'works' })">作品</button><button tabindex="0" role="tab" :aria-selected="viewMode === 'artists'" :class="{ active: viewMode === 'artists' }" @tap="registeredUiAction(() => { viewMode = 'artists' })">化妆师</button></view></view>

    <view id="discovery-search" class="search-tools">
      <view class="search surface" role="search" @tap="registeredUiAction(openFilters, $event)"><XiamiIcon name="search" :size="19" /><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="filters.query" :aria-label="viewMode === 'artists' ? '搜索化妆师和服务' : '搜索作品'" maxlength="60" :placeholder="viewMode === 'artists' ? '搜化妆师、风格或服务' : '搜风格、场景或作品'" confirm-type="search" @focus="registeredUiAction(openFilters, $event)" /></RegisteredInputGuard><button tabindex="0" role="button" v-if="filters.query" class="clear-query" aria-label="清空搜索" @tap.stop="registeredUiAction(() => { filters.query = '' })"><XiamiIcon name="close" tone="muted" :size="17" /></button></view>
      <button tabindex="0" role="button" class="filter-toggle" :class="{ 'filter-toggle--open': filterOpen }" :aria-expanded="filterOpen" aria-controls="discovery-filter-panel" @tap="registeredUiAction(() => { filterOpen ? cancelFilters() : openFilters() })"><XiamiIcon name="filter" :size="19" /><text>筛选</text><text v-if="activeFilterCount" class="filter-toggle__count">{{ activeFilterCount }}</text></button>
    </view>
    <view v-if="filterOpen" id="discovery-filter-panel" class="filter-panel surface" role="region" aria-label="筛选条件">
      <view class="filter-panel__heading"><view><text role="heading" aria-level="2">筛选条件</text><text>选好后应用</text></view><button tabindex="0" role="button" aria-label="取消筛选并收起" @tap="registeredUiAction(cancelFilters, $event)"><XiamiIcon name="close" tone="muted" :size="21" /></button></view>
      <view class="selected-summary"><text :aria-label="`已选条件：${filterSummary}`">{{ filterSummary }}</text><button tabindex="0" role="button" @tap="registeredUiAction(resetFilters, $event)">清除</button></view>
      <view class="filter-group" role="group" aria-label="地区"><text class="filter-label">地区</text><CampusAreaOptions :areas="store.config.areas" :selected-ids="draftFilters.areaId ? [draftFilters.areaId] : []" allow-all @select="registeredUiAction((id) => { draftFilters.areaId = id }, $event)" /></view>
      <view class="filter-group" role="group" aria-label="风格"><text class="filter-label">风格</text><view class="filter-choices"><button tabindex="0" role="button" class="filter-choice" :class="{ 'filter-choice--active': !draftFilters.style }" :aria-pressed="!draftFilters.style" @tap="registeredUiAction(() => { draftFilters.style = '' })"><XiamiIcon v-if="!draftFilters.style" name="check" :size="15" /><text>不限风格</text></button><button tabindex="0" role="button" v-for="style in store.config.styleTags" :key="style" class="filter-choice" :class="{ 'filter-choice--active': draftFilters.style === style }" :aria-pressed="draftFilters.style === style" @tap="registeredUiAction(() => { draftFilters.style = style })"><XiamiIcon v-if="draftFilters.style === style" name="check" :size="15" /><text>{{ style }}</text></button></view></view>
      <view class="filter-group" role="group" aria-label="场景"><text class="filter-label">场景</text><view class="filter-choices"><button tabindex="0" role="button" class="filter-choice" :class="{ 'filter-choice--active': !draftFilters.scene }" :aria-pressed="!draftFilters.scene" @tap="registeredUiAction(() => { draftFilters.scene = '' })"><XiamiIcon v-if="!draftFilters.scene" name="check" :size="15" /><text>不限场景</text></button><button tabindex="0" role="button" v-for="scene in store.config.sceneTags" :key="scene" class="filter-choice" :class="{ 'filter-choice--active': draftFilters.scene === scene }" :aria-pressed="draftFilters.scene === scene" @tap="registeredUiAction(() => { draftFilters.scene = scene })"><XiamiIcon v-if="draftFilters.scene === scene" name="check" :size="15" /><text>{{ scene }}</text></button></view></view>
      <view class="filter-group" role="group" aria-label="预算"><text class="filter-label">参考费用</text><view class="filter-choices filter-choices--budget"><button tabindex="0" role="button" class="filter-choice" :class="{ 'filter-choice--active': isDraftBudget() }" :aria-pressed="isDraftBudget()" @tap="registeredUiAction(() => { setDraftBudget() })"><XiamiIcon v-if="isDraftBudget()" name="check" :size="15" /><text>不限预算</text></button><button tabindex="0" role="button" v-for="range in budgetRanges" :key="range.id" class="filter-choice" :class="{ 'filter-choice--active': isDraftBudget(range.min, range.max) }" :aria-pressed="isDraftBudget(range.min, range.max)" @tap="registeredUiAction(() => { setDraftBudget(range.min, range.max) })"><XiamiIcon v-if="isDraftBudget(range.min, range.max)" name="check" :size="15" /><text>{{ range.label }}</text></button></view></view>
      <view v-if="viewMode === 'artists'" class="filter-group" role="group" aria-label="化妆师服务选项"><text class="filter-label">服务与排序</text><button tabindex="0" role="button" class="filter-choice filter-choice--onsite" :class="{ 'filter-choice--active': draftFilters.onSiteOnly }" :aria-pressed="draftFilters.onSiteOnly" @tap="registeredUiAction(() => { draftFilters.onSiteOnly = !draftFilters.onSiteOnly })"><XiamiIcon :name="draftFilters.onSiteOnly ? 'check' : 'plus'" :size="15" /><text>有可上门项目</text></button><view class="filter-choices filter-choices--sort"><button tabindex="0" role="button" v-for="(sort, index) in sortOptions" :key="sort" class="filter-choice" :class="{ 'filter-choice--active': draftFilters.sortIndex === index }" :aria-pressed="draftFilters.sortIndex === index" @tap="registeredUiAction(() => { draftFilters.sortIndex = index })"><XiamiIcon v-if="draftFilters.sortIndex === index" name="check" :size="15" /><text>{{ sort }}</text></button></view></view>
      <view class="filter-panel__actions"><button tabindex="0" role="button" class="filter-reset" @tap="registeredUiAction(resetDraft, $event)">清空条件</button><button tabindex="0" role="button" class="filter-cancel" @tap="registeredUiAction(cancelFilters, $event)">取消</button><button tabindex="0" role="button" class="filter-apply" @tap="registeredUiAction(applyFilters, $event)">应用筛选</button></view>
    </view>

    <view class="result-heading" aria-live="polite"><text>{{ store.loading ? '发现妆造灵感' : viewMode === 'artists' ? `${resultCount} 位化妆师` : `${resultCount} 个作品` }}</text><button tabindex="0" role="button" @tap="registeredUiAction(() => { navigate('/pages/campaign/index') })"><text>团体约妆</text><XiamiIcon name="chevron-right" tone="muted" :size="15" /></button></view>
    <BrandLoading v-if="store.loading" :label="viewMode === 'works' ? '正在准备作品' : '正在寻找化妆师'" />
    <EmptyState v-else-if="store.loadError" title="内容加载失败" :description="store.loadError" action="重试" @action="registeredUiAction(store.loadPublicCatalog, $event)" />
    <view v-else-if="viewMode === 'works' && results.length" class="work-grid"><ArtworkCard v-for="work in results" :key="work.id" :work="work" :artist="store.getPublicArtist(work.artistId)" :area-name="store.areaName(work.areaId)" :favorite="store.isFavorite(work.id)" :favorite-count="store.favoriteCount(work)" @favorite="registeredUiAction(() => { store.toggleFavorite(work.id) })" @open="registeredUiAction(() => { navigate('/pages/works/detail', { id: work.id }) })" /></view>
    <view v-else-if="viewMode === 'artists' && artists.length" class="artist-list"><view v-for="artist in artists" :key="artist.id" class="artist-result"><ArtistCard :artist="artist" :area-name="artist.areaIds.map(store.areaName).join(' / ')" :work-count="store.artistWorks(artist.id).length" :cover="store.artistWorks(artist.id)[0]?.image" @open="registeredUiAction(() => { navigate('/pages/artist/index', { id: artist.id }) })" /><button tabindex="0" role="button" class="compare-select" :class="{ 'compare-select--active': comparisonIds.includes(artist.id) }" :aria-pressed="comparisonIds.includes(artist.id)" :aria-label="`${comparisonIds.includes(artist.id) ? '移出' : '加入'}对比：${artist.displayName}`" @tap="registeredUiAction(() => { toggleComparison(artist.id) })"><XiamiIcon :name="comparisonIds.includes(artist.id) ? 'check' : 'plus'" :size="16" /><text>{{ comparisonIds.includes(artist.id) ? '已加入对比' : '加入对比' }}</text></button></view></view>
    <EmptyState v-else :title="viewMode === 'artists' ? '没有找到符合条件的化妆师' : '没有找到合适的作品'" :description="viewMode === 'artists' ? '试着放宽地区、风格或价格条件。未填写上门信息的服务不会计入上门筛选。' : '试着放宽地区、风格、场景或价格条件。'" action="清除筛选" @action="registeredUiAction(resetFilters, $event)" />
    <text v-if="resultCount && !store.loading && !store.loadError" class="list-end">费用与服务，以双方确认为准</text>

    <view v-if="viewMode === 'artists' && selectedArtists.length" class="compare-tray"><view><text>已选 {{ selectedArtists.length }}/3 位</text><text>{{ selectedArtists.map((artist) => artist.displayName).join('、') }}</text></view><button tabindex="0" role="button" :disabled="isRegistered() && (selectedArtists.length < 2)" @tap="registeredUiAction(showComparison, $event)">{{ selectedArtists.length < 2 ? '再选 1 位' : '查看对比' }}</button><button tabindex="0" role="button" class="clear-comparison" @tap="registeredUiAction(() => { comparisonIds = [] })">清空</button></view>
    <view v-if="comparing" class="comparison-mask" @tap="registeredUiAction(() => { comparing = false })"><view class="comparison-sheet" role="dialog" aria-modal="true" aria-label="化妆师对比" @tap.stop><view class="comparison-heading"><view><text role="heading" aria-level="2">化妆师对比</text><text>左右滑动 · 缺项待确认</text></view><button tabindex="0" role="button" aria-label="关闭对比" @tap="registeredUiAction(() => { comparing = false })"><XiamiIcon name="close" tone="muted" :size="22" /></button></view><scroll-view scroll-x :show-scrollbar="true"><view class="comparison-columns"><view v-for="artist in selectedArtists" :key="artist.id" class="comparison-column"><text class="comparison-name">{{ artist.displayName }}</text><text v-if="artist.isDemo" class="demo-badge">演示资料</text><view><text>主页参考起价</text><text>{{ artist.referencePrice > 0 ? `¥${artist.referencePrice} 起` : '待确认' }}</text></view><view><text>服务地区</text><text>{{ artist.areaIds.map(store.areaName).join(' / ') }}</text></view><view><text>风格 / 场景</text><text>{{ artist.styles.join(' / ') }} · {{ artist.scenes.join(' / ') }}</text></view><view><text>预计时长</text><text>{{ durationSummary(artist) }}</text></view><view><text>上门服务</text><text>{{ onSiteSummary(artist) }}</text></view><view><text>服务项目与费用</text><text v-for="service in artist.services" :key="service.id">{{ service.name }}：{{ service.referencePrice > 0 ? `¥${service.referencePrice}/${service.priceUnit}` : '费用待确认' }} · 包含：{{ service.inclusions?.length ? service.inclusions.join(' / ') : '待确认' }} · 人数上限：{{ service.maxPeople ? `${service.maxPeople} 人` : '待确认' }}</text><text v-if="!artist.services.length">待确认</text></view><view><text>可用档期</text><text>请联系确认</text></view><button tabindex="0" role="button" @tap="registeredUiAction(() => { comparing = false; navigate('/pages/artist/index', { id: artist.id }) })"><text>主页与联系方式</text><XiamiIcon name="arrow-right" :size="17" /></button></view></view></scroll-view></view></view>
  </view>
</template>

<style scoped lang="scss">
button::after { border: 0; }
.discovery-heading { margin: 28rpx 0 24rpx; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.discovery-heading > text { font-size: 24px; font-weight: 750; line-height: 1.4; letter-spacing: -.5px; }
.mode-switch { display: flex; align-items: center; gap: 24rpx; }
.mode-switch button { min-height: 44px; margin: 0; padding: 10rpx 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; color: var(--makeup-secondary); font-size: 15px; white-space: nowrap; }
.mode-switch .active { border-color: var(--makeup-primary); color: var(--makeup-primary); font-weight: 700; }
.search-tools { display: flex; align-items: stretch; gap: 12rpx; scroll-margin-top: 16rpx; }
.search { flex: 1; min-width: 0; min-height: max(100rpx, 48px); padding: 8rpx 16rpx 8rpx 20rpx; display: flex; align-items: center; gap: 14rpx; color: var(--makeup-primary); box-shadow: none; }
.search input { flex: 1; min-width: 0; color: var(--makeup-text); font-size: 15px; }
.clear-query { width: 44px; min-height: 44px; margin: -8rpx -16rpx -8rpx 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: center; background: transparent; color: var(--makeup-secondary); }
.filter-toggle { min-height: max(100rpx, 48px); margin: 0; padding: 12rpx 16rpx; border: 1px solid var(--makeup-border); border-radius: 18rpx; display: flex; align-items: center; justify-content: center; gap: 8rpx; background: var(--makeup-card); color: var(--makeup-primary); font-size: 14px; font-weight: 650; line-height: 1.4; }
.filter-toggle--open { border-color: var(--makeup-primary); background: var(--makeup-soft); }
.filter-toggle__count { min-width: 30rpx; height: 30rpx; padding: 0 4rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--makeup-primary); color: var(--makeup-card); font-size: 11px; }
.selected-summary { min-height: 44px; display: flex; align-items: center; gap: 14rpx; color: var(--makeup-secondary); font-size: 12px; }
.selected-summary > text { flex: 1; min-width: 0; line-height: 1.5; overflow-wrap: anywhere; }
.selected-summary > button { min-height: 44px; margin: 0; padding: 0 0 0 12rpx; flex: none; background: transparent; color: var(--makeup-primary); font-size: 13px; }
.filter-panel { margin-top: 16rpx; padding: 24rpx; box-shadow: none; }
.filter-panel__heading { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.filter-panel__heading > view { display: flex; flex-direction: column; gap: 6rpx; }
.filter-panel__heading > view > text:first-child { font-size: 17px; font-weight: 700; }
.filter-panel__heading > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.filter-panel__heading > button { width: 44px; min-height: 44px; margin: 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: center; background: transparent; color: var(--makeup-secondary); }
.filter-group { margin-top: 28rpx; }
.filter-label { display: block; margin-bottom: 14rpx; font-size: 15px; font-weight: 650; }
.filter-choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12rpx; }
.filter-choices--budget, .filter-choices--sort { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.filter-choice { width: 100%; min-width: 0; min-height: 44px; margin: 0; padding: 12rpx 8rpx; border: 1px solid var(--makeup-border); border-radius: 12rpx; display: flex; align-items: center; justify-content: center; gap: 6rpx; background: var(--makeup-card); color: var(--makeup-secondary); font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
.filter-choice--active { border-color: var(--makeup-primary); background: var(--makeup-soft); color: var(--makeup-primary); font-weight: 650; }
.filter-choice--onsite { margin-bottom: 12rpx; }
.filter-panel__actions { margin-top: 28rpx; padding-top: 24rpx; border-top: 1px solid var(--makeup-border); display: grid; grid-template-columns: 1fr .65fr 1.35fr; gap: 12rpx; }
.filter-panel__actions > button { min-width: 0; min-height: 44px; margin: 0; padding: 12rpx 4rpx; border-radius: 14rpx; font-size: 14px; line-height: 1.4; }
.filter-reset { background: transparent; color: var(--makeup-secondary); }
.filter-cancel { background: var(--makeup-bg); color: var(--makeup-text); }
.filter-apply { background: var(--makeup-primary); color: var(--makeup-card); font-weight: 650; }
.result-heading { min-height: 44px; margin: 16rpx 0 12rpx; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.5; }
.result-heading > button { min-height: 44px; margin: 0; padding: 0; display: flex; align-items: center; gap: 6rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; line-height: 1.4; }
.result-heading > text:first-child { color: var(--makeup-text); font-size: 14px; font-weight: 650; }
.work-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24rpx; }
.artist-list { display: flex; flex-direction: column; gap: 24rpx; }
.artist-result { overflow: hidden; border: 1px solid var(--makeup-border); border-radius: 20rpx; background: var(--makeup-card); }
.artist-result :deep(.artist) { border: 0; box-shadow: none; }
.compare-select { width: 100%; min-height: 44px; margin: 0; padding: 14rpx 24rpx; border-top: 1px solid var(--makeup-border); border-radius: 0; display: flex; align-items: center; justify-content: center; gap: 10rpx; background: transparent; color: var(--makeup-primary); font-size: 14px; }
.compare-select--active { background: var(--makeup-soft); font-weight: 650; }
.list-end { display: block; padding: 36rpx 0 24rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.6; text-align: center; }
.discover-page--selected { padding-bottom: calc(288rpx + var(--makeup-safe-bottom)); }
.compare-tray { position: fixed; z-index: 35; left: 0; right: 0; bottom: calc(104rpx + var(--makeup-safe-bottom)); padding: 18rpx 24rpx; border-top: 1px solid var(--makeup-border); display: flex; align-items: center; gap: 14rpx; background: var(--makeup-card); }
.compare-tray > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; font-size: 14px; }
.compare-tray > view text:last-child { overflow: hidden; color: var(--makeup-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.compare-tray button { min-height: 44px; margin: 0; padding: 14rpx 18rpx; border-radius: 14rpx; background: var(--makeup-primary); color: var(--makeup-card); font-size: 14px; line-height: 1.4; }
.compare-tray button[disabled] { opacity: .55; }
.compare-tray .clear-comparison { padding: 14rpx 8rpx; background: transparent; color: var(--makeup-secondary); }
.comparison-mask { position: fixed; z-index: 80; inset: 0; bottom: var(--window-bottom, 0px); display: flex; align-items: flex-end; background: rgba(48, 42, 45, .3); }
.comparison-sheet { width: 100%; max-height: 90vh; padding: 28rpx 24rpx calc(28rpx + var(--makeup-safe-bottom)); overflow-y: auto; border-radius: 28rpx 28rpx 0 0; background: var(--makeup-bg); }
.comparison-heading { margin-bottom: 24rpx; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.comparison-heading > view { display: flex; flex-direction: column; gap: 8rpx; font-size: 18px; font-weight: 700; }
.comparison-heading > view text:last-child { color: var(--makeup-secondary); font-size: 12px; font-weight: 400; line-height: 1.5; }
.comparison-heading > button { width: 44px; min-height: 44px; margin: 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: center; background: transparent; color: var(--makeup-secondary); }
.comparison-columns { display: flex; gap: 20rpx; padding-bottom: 8rpx; }
.comparison-column { width: 340rpx; flex: none; padding: 24rpx; border: 1px solid var(--makeup-border); border-radius: 18rpx; background: var(--makeup-card); }
.comparison-name { display: block; min-height: 70rpx; font-size: 17px; font-weight: 700; }
.comparison-column > view { padding: 20rpx 0; border-bottom: 1px solid var(--makeup-border); display: flex; flex-direction: column; gap: 8rpx; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.comparison-column > view > text:first-child { color: var(--makeup-secondary); font-size: 12px; }
.comparison-column > button { width: 100%; min-height: 44px; margin-top: 20rpx; padding: 12rpx; border-radius: 14rpx; display: flex; align-items: center; justify-content: space-between; gap: 8rpx; background: var(--makeup-soft); color: var(--makeup-primary); font-size: 14px; }
@media (max-width: 340px) { .discovery-heading > text { font-size: 22px; } .mode-switch { gap: 16rpx; } .search { padding-left: 16rpx; padding-right: 12rpx; gap: 10rpx; } .filter-toggle { gap: 6rpx; padding-left: 12rpx; padding-right: 12rpx; } .filter-panel { padding: 20rpx; } .filter-choices { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 768px) { .compare-tray { left: 50%; right: auto; width: 600px; transform: translateX(-50%); } .comparison-sheet { max-width: 600px; margin: 0 auto; } }
.discovery-heading { margin: 0 0 24rpx; } .mode-switch { width: 100%; } .mode-switch > button { flex: 1; }
</style>

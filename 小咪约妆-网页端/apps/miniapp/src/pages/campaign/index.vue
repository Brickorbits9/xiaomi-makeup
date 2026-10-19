<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { registeredUiAction } from '@/utils/registeredUi'

import PageIntro from '@/components/PageIntro.vue'
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { CampaignStatus } from '@makeup-tool/contracts'
import ArtistCard from '@/components/ArtistCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import { runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
const store = useMakeupToolStore()
const campaignId = ref('')
const loading = ref(false)
const error = ref('')
const items = computed(() => store.campaigns.filter((item) => item.status === CampaignStatus.PUBLISHED && store.config.areas.some(area => area.enabled && area.id === item.areaId) && (!campaignId.value || item.id === campaignId.value)))
onLoad((query) => { campaignId.value = String(query?.id || '') })
onShow(() => { void load() })
async function load() { loading.value = true; error.value = ''; try { await store.loadCampaigns() } catch (cause) { error.value = cause instanceof Error ? cause.message : '活动信息暂未加载' } finally { loading.value = false } }
function artists(ids: string[]) { return store.publicArtists.filter((item) => ids.includes(item.id)) }
</script>
<template>
  <view class="page"><MakeupToolHeader back title="活动与团体约妆"/><PageIntro kicker="GROUP MAKEUP" title="活动与团体约妆" description="已开放校园内的活动 · 微信聊好，再预约具体时段。" icon="users" /><BrandLoading v-if="loading" label="正在准备活动" /><EmptyState v-else-if="error" title="活动暂时没加载出来" :description="error" action="重新加载" @action="registeredUiAction(load, $event)"/><view v-else-if="items.length" class="stack"><view v-for="item in items" :key="item.id" class="public-campaign surface"><view class="public-campaign__label"><text>{{ item.isSponsored ? '广告 · 赞助内容' : '活动资源计划' }}</text><text v-if="runtimeConfig.isDemo" class="demo-badge">演示活动</text></view><view class="campaign-identity"><XiamiIcon name="users" :size="28"/><text class="public-campaign__title">{{ item.title }}</text></view><text class="public-campaign__facts">{{ item.date }} · {{ store.areaName(item.areaId) }} · {{ item.scene }}</text><text class="public-campaign__facts">计划 {{ item.people }} 人{{ item.budgetPerPerson !== undefined ? ` · 每人参考预算 ¥${item.budgetPerPerson}` : '' }}</text><text class="public-campaign__description">{{ item.description }}</text><text v-if="item.isSponsored" class="public-campaign__sponsor">赞助方：{{ item.sponsorName }}</text><text class="public-campaign__subtitle">受邀化妆师</text><text class="field-help">受邀不代表档期确认；费用与时间另行协商。</text><view class="stack"><ArtistCard v-for="artist in artists(item.assignedArtistIds)" :key="artist.id" :artist="artist" :area-name="store.areaName(item.areaId)" :work-count="store.artistWorks(artist.id).length" :cover="store.artistWorks(artist.id)[0]?.image" @open="registeredUiAction(() => { navigate('/pages/artist/index', { id: artist.id }) })"/></view><text v-if="!artists(item.assignedArtistIds).length" class="field-help">管理团队正在协调公开化妆师资源。</text></view></view><EmptyState v-else title="暂无公开活动" description="公开活动和赞助内容会在这里展示。"/></view>
</template>
<style scoped lang="scss">
.public-campaign { padding: 28rpx; }
.public-campaign__label { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; color: var(--makeup-sage-deep); font-size: 12px; }
.public-campaign__title { display: block; font-size: 17px; font-weight: 750; margin: 18rpx 0 12rpx; }
.public-campaign__facts { display: block; color: var(--makeup-secondary); font-size: 12px; margin-top: 6rpx; }
.public-campaign__description { display: block; margin-top: 24rpx; color: var(--makeup-text); font-size: 13px; white-space: pre-wrap; }
.public-campaign__sponsor { display: block; margin-top: 20rpx; padding: 16rpx; background: var(--makeup-soft); color: var(--makeup-secondary); font-size: 12px; border-radius: 16rpx; }
.public-campaign__subtitle { display: block; margin-top: 32rpx; font-size: 15px; font-weight: 700; }

.portal-intro { padding: 0; border: 0; border-radius: 0; background: transparent; margin: 24rpx 0; font-size: 15px; color: var(--makeup-secondary); }
.public-campaign { padding: 30rpx 0; border: 0; border-radius: 0; border-bottom: 1rpx solid var(--makeup-border); background: transparent; }
.public-campaign__label { font-size: 13px; }
.public-campaign__title { margin: 18rpx 0; font-size: 21px; line-height: 1.45; }
.public-campaign__facts { font-size: 15px; }
.public-campaign__description { font-size: 15px; line-height: 1.7; }
.public-campaign__sponsor { padding: 16rpx 0; border-top: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; font-size: 15px; }
.public-campaign__subtitle { font-size: 16px; }

.campaign-identity { display: flex; align-items: center; gap: 20rpx; margin: 24rpx 0; } .campaign-identity > text { flex: 1; min-width: 0; font-size: 18px; font-weight: 600; line-height: 1.5; }
</style>

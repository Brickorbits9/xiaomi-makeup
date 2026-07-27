<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAphroStore } from '@/stores/aphro'
import { currency } from '@/utils/format'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const serviceId = ref('')
const service = computed(() => store.getService(serviceId.value))
const artist = computed(() => service.value ? store.getArtist(service.value.artistId) : undefined)
onLoad((options) => { serviceId.value = typeof options?.id === 'string' ? options.id : '' })
</script>
<template>
  <view class="page service-page">
    <AphroHeader back title="服务详情" eyebrow="SERVICE" />
    <template v-if="service && artist">
      <view class="service-hero"><text class="eyebrow">{{ artist.displayName }} · APHRO VERIFIED</text><text class="service-hero__title">{{ service.name }}</text><text class="service-hero__summary">{{ service.summary }}</text><view class="service-hero__meta"><view><text class="service-hero__price">{{ currency(service.priceFrom) }}</text><text> 起 / {{ service.priceUnit }}</text></view><text>约 {{ service.durationMin }} 分钟</text><text>{{ artist.areaName }}</text></view></view>
      <view class="detail-section"><text class="detail-section__title">服务包含</text><view class="check-list"><view v-for="item in service.inclusions" :key="item"><text>✓</text><text>{{ item }}</text></view></view></view>
      <view v-if="service.addons.length" class="detail-section"><text class="detail-section__title">可选加项</text><view v-for="addon in service.addons" :key="addon.id" class="addon"><text>{{ addon.name }}</text><text>+ {{ currency(addon.price) }} / {{ addon.unit }}</text></view><text class="detail-section__note">加项在需求确认后锁定，当前仅作费用预览。</text></view>
      <view class="detail-section"><text class="detail-section__title">到场前准备</text><view class="number-list"><view v-for="(item, index) in service.preparation" :key="item"><text>{{ String(index + 1).padStart(2, '0') }}</text><text>{{ item }}</text></view></view></view>
      <view class="detail-section"><text class="detail-section__title">取消说明</text><text class="detail-section__body">{{ service.cancellationPolicy }}</text><text class="detail-section__note">MVP 不接真实支付，取消与退款仅记录模拟状态。</text></view>
      <view class="risk-note"><text>皮肤与特殊需求</text><text>请主动填写过敏史或特殊需求；平台和妆造师不会进行医疗诊断，服务仅限非医疗妆造。</text></view>
      <view class="sticky-action"><AphroButton @tap="navigate('/pages/booking/index', { artistId: artist.id, serviceId: service.id })">选择档期 · {{ currency(service.priceFrom) }} 起</AphroButton></view>
    </template>
    <EmptyState v-else title="服务暂不可用" description="服务可能正在审核、已停用或被删除。" />
  </view>
</template>
<style scoped lang="scss">
.service-page { padding-bottom: calc(170rpx + var(--aphro-safe-bottom)); }.service-hero { margin: 0 -40rpx; padding: 60rpx 40rpx 48rpx; background: var(--aphro-stone); }.service-hero__title { display: block; max-width: 580rpx; margin-top: 16rpx; font-family: "Songti SC", STSong, serif; font-size: 52rpx; line-height: 1.3; }.service-hero__summary { display: block; margin-top: 18rpx; color: #5f574f; font-size: 25rpx; }.service-hero__meta { margin-top: 34rpx; padding-top: 26rpx; display: flex; flex-wrap: wrap; gap: 14rpx 28rpx; border-top: 1rpx solid rgba(251,249,245,.52); color: #5f574f; font-size: 22rpx; }.service-hero__price { color: var(--aphro-graphite); font-size: 33rpx; font-weight: 600; }
.detail-section { padding: 48rpx 0; border-bottom: 1rpx solid var(--aphro-line); }.detail-section__title { display: block; margin-bottom: 24rpx; font-family: "Songti SC", STSong, serif; font-size: 34rpx; }.detail-section__body { font-size: 25rpx; line-height: 1.75; }.detail-section__note { display: block; margin-top: 18rpx; color: var(--aphro-muted); font-size: 22rpx; }
.check-list view { min-height: 68rpx; display: flex; align-items: center; gap: 18rpx; }.check-list view text:first-child { color: var(--aphro-gold); }.addon { min-height: 82rpx; display: flex; align-items: center; justify-content: space-between; border-bottom: 1rpx solid var(--aphro-line); font-size: 25rpx; }.addon text:last-child { color: var(--aphro-muted); }.number-list view { min-height: 84rpx; display: flex; align-items: center; gap: 24rpx; }.number-list view text:first-child { color: var(--aphro-gold); font-family: serif; font-size: 22rpx; }.risk-note { margin-top: 42rpx; padding: 26rpx; border: 1rpx solid rgba(146,119,117,.35); border-radius: 14rpx; color: var(--aphro-muted); font-size: 22rpx; }.risk-note text { display: block; }.risk-note text:first-child { margin-bottom: 8rpx; color: var(--aphro-risk); font-weight: 600; }
</style>

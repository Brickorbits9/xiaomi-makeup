<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { registeredUiAction } from '@/utils/registeredUi'

import { computed, ref } from 'vue'
import { serviceGenderScopeLabel } from '@/utils/genderPresentation'
import type { ArtistProfile } from '@makeup-tool/contracts'
import XiamiIcon from './XiamiIcon.vue'
const props = defineProps<{ artist: ArtistProfile; areaName: string; workCount?: number; cover?: string }>()
defineEmits<{ open: [] }>()
const imageFailed = ref(false)
const serviceSummary = computed(() => { const service = props.artist.services[0]; if (!service) return '服务内容待确认'; return `${service.name} · ${service.durationMinutes ? `${service.durationMinutes} 分钟` : '时长待确认'}` })
</script>
<template>
  <button class="artist" :aria-label="`查看${artist.displayName}的主页`" @tap="registeredUiAction(() => { $emit('open') })">
    <view class="artist__visual"><CloudImage v-if="!imageFailed" class="artist__avatar" :src="cover || artist.avatar" :aria-label="artist.displayName" mode="aspectFill" @error="imageFailed = true" /><view v-else class="artist__fallback"><XiamiIcon name="user" tone="muted" :size="30" /></view></view>
    <view class="artist__body"><view class="artist__headline"><text class="artist__name">{{ artist.displayName }}</text></view><text class="artist__meta">{{ areaName }} · {{ artist.styles.slice(0, 2).join(' / ') }}</text><text class="artist__bio">{{ serviceSummary }}</text><text class="artist__scope">{{ serviceGenderScopeLabel(artist) }}</text><text class="artist__stats">{{ workCount ?? 0 }} 个作品 · {{ artist.services.length }} 项服务{{ artist.isDemo && artist.rating ? ` · ${artist.rating.toFixed(1)} 演示评分` : ' · 资料已审核' }}</text><text class="artist__price">{{ artist.referencePrice > 0 ? `¥${artist.referencePrice} 起` : '费用待确认' }}<text class="artist__price-note"> · 参考价</text></text></view>
    <XiamiIcon name="chevron-right" tone="muted" :size="16" />
  </button>
</template>
<style scoped lang="scss">
.artist { width: 100%; margin: 0; padding: 16px 0; border-bottom: 1px solid var(--makeup-border); border-radius: 0; display: flex; align-items: center; gap: 12px; background: transparent; color: var(--makeup-text); text-align: left; line-height: 1.5; }
.artist__visual, .artist__avatar, .artist__fallback { width: 86px; height: 112px; flex: none; border-radius: 8px; background: #EDE4E2; }
.artist__avatar { display: block; }
.artist__fallback { display: flex; align-items: center; justify-content: center; }
.artist__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.artist__headline { display: flex; align-items: center; gap: 6px; }
.artist__name { font-size: 16px; font-weight: 600; }
.artist__meta, .artist__bio { color: var(--makeup-secondary); font-size: 13px; }
.artist__scope { color: var(--makeup-primary); font-size: 12px; }
.artist__stats { color: var(--makeup-secondary); font-size: 11px; }
.artist__price { color: var(--makeup-text); font-size: 15px; font-weight: 600; }
.artist__price-note { color: var(--makeup-secondary); font-size: 12px; font-weight: 400; }
@media (max-width: 360px) { .artist__visual, .artist__avatar, .artist__fallback { width: 72px; height: 100px; } }
</style>

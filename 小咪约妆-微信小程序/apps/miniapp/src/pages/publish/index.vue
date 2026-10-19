<script setup lang="ts">
import { registeredUiAction } from '@/utils/registeredUi'

import { computed } from 'vue'
import { UserRole } from '@makeup-tool/contracts'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import PageIntro from '@/components/PageIntro.vue'
import FeatureLink from '@/components/FeatureLink.vue'
import InfoNote from '@/components/InfoNote.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { runtimeConfig } from '@/services/api'
import { navigate } from '@/utils/navigation'
const store = useMakeupToolStore()
const artist = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const admin = computed(() => store.signedIn && store.sessionRole === UserRole.ADMIN)
</script>
<template>
  <view class="page page--tab workspace-hub"><MakeupToolHeader title="工作台"/>
    <PageIntro :kicker="admin ? 'TEAM OPERATIONS' : artist ? 'ARTIST WORKSPACE' : 'MY APPOINTMENTS'" :title="admin ? '让每一次协作有序' : artist ? '把下一次妆造安排好' : '为喜欢的妆造，留个时间'" :description="admin ? '审核、账户与活动。' : artist ? '预约与档期，从容安排。' : '微信聊好，再回来预约。'" />
    <MakeupToolButton @tap="registeredUiAction(() => { navigate(admin ? '/pages/admin/operations' : artist ? '/pages/workspace/index' : '/pages/booking/index') })">{{ admin ? '进入团队工作台' : artist ? '进入化妆师工作台' : '查看我的预约' }} <XiamiIcon name="arrow-right" tone="white" :size="18"/></MakeupToolButton>
    <view v-if="artist || admin" class="hub-shortcuts"><button v-if="artist" @tap="registeredUiAction(() => { navigate('/pages/workspace/calendar') })"><XiamiIcon name="calendar" :size="24"/><text>档期日历</text></button><button v-if="artist" @tap="registeredUiAction(() => { navigate('/pages/publisher/editor') })"><XiamiIcon name="image" :size="24"/><text>作品管理</text></button><button v-if="admin" @tap="registeredUiAction(() => { navigate('/pages/admin/index', { tab: 'profiles' }) })"><XiamiIcon name="shield" :size="24"/><text>内容审核</text></button><button v-if="admin" @tap="registeredUiAction(() => { navigate('/pages/admin/operations', { tab: 'campaigns' }) })"><XiamiIcon name="users" :size="24"/><text>活动与资源</text></button></view>
    <view class="section-heading"><text class="section-heading__title">更多服务</text></view>
    <view class="workspace-menu">
      <FeatureLink title="需求匹配" description="整理预算与风格" icon="sparkle" @tap="registeredUiAction(() => { navigate('/pages/match/index') })" />
      <FeatureLink title="团体约妆" description="活动与化妆师资源" icon="users" @tap="registeredUiAction(() => { navigate('/pages/campaign/index') })" />
      <FeatureLink v-if="!artist && !admin" title="我是化妆师" description="入驻与服务管理" icon="brush" @tap="registeredUiAction(() => { navigate('/pages/workspace/index') })" />
    </view>
    <InfoNote v-if="runtimeConfig.isDemo" title="本机演示说明">三端使用独立身份与工作区；真实微信绑定与提醒需在微信环境验证。</InfoNote>
  </view>
</template>
<style scoped lang="scss">
.hub-shortcuts { display: grid; grid-template-columns: 1fr 1fr; gap: 18rpx; margin-top: 28rpx; }
.hub-shortcuts > button { min-height: 72px; margin: 0; padding: 24rpx; display: flex; align-items: center; justify-content: center; gap: 16rpx; border: 1rpx solid var(--makeup-border); border-radius: 12px; background: var(--makeup-card); color: var(--makeup-text); font-size: 15px; }
.workspace-menu { border-top: 1rpx solid var(--makeup-border); }
</style>

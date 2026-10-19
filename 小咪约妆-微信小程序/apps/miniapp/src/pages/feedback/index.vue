<script setup lang="ts">
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { FeedbackReason, type FeedbackTargetType } from '@makeup-tool/contracts'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { runtimeConfig } from '@/services/api'

const store = useMakeupToolStore()
const targetType = ref<FeedbackTargetType>('APP')
const targetId = ref('')
const reason = ref<FeedbackReason>(FeedbackReason.OTHER)
const description = ref('')
const submitted = ref(false)
const submitting = ref(false)
useAccountDraftReset(() => store.account, () => { reason.value = FeedbackReason.OTHER; description.value = ''; submitted.value = false; submitting.value = false })
const options = [
  { value: FeedbackReason.SEXUAL_CONTENT, label: '色情内容' },
  { value: FeedbackReason.GAMBLING, label: '赌博或博彩信息' },
  { value: FeedbackReason.DRUGS, label: '毒品相关违法信息' },
  { value: FeedbackReason.ILLEGAL_REDIRECT, label: '未经允许的外站引流' },
  { value: FeedbackReason.FALSE_INFORMATION, label: '虚假信息' },
  { value: FeedbackReason.STOLEN_WORK, label: '盗用作品' },
  { value: FeedbackReason.FRAUD, label: '诈骗风险' },
  { value: FeedbackReason.OTHER, label: '其他问题' },
]
onLoad((query) => { if (['WORK', 'ARTIST', 'APP'].includes(String(query?.type))) targetType.value = String(query?.type) as FeedbackTargetType; targetId.value = String(query?.id || '') })
async function submit() {
  if (submitting.value || submitted.value) return
  if (description.value.trim().length < 4) { uni.showToast({ title: '请简要说明问题', icon: 'none' }); return }
  const isCurrent = captureAccountDraftSession(store)
  submitting.value = true
  try { await store.report(targetType.value, targetId.value || undefined, reason.value, description.value.trim()); if (isCurrent()) submitted.value = true }
  catch (error) { if (!isCurrent()) return; uni.showToast({ title: error instanceof Error ? error.message : '提交失败', icon: 'none' }) }
  finally { if (isCurrent()) submitting.value = false }
}
function goBack() { if (getCurrentPages().length > 1) uni.navigateBack(); else uni.switchTab({ url: '/pages/home/index' }) }
</script>

<template>
  <view class="page feedback-page">
    <MakeupToolHeader back title="举报与反馈" /><PageIntro kicker="WE ARE LISTENING" title="举报与反馈" description="帮助我们改进体验。" icon="help" />
    <view v-if="!submitted">
      
      <text class="field-label">反馈对象</text><view class="target surface">{{ targetType === 'WORK' ? '作品' : targetType === 'ARTIST' ? '化妆师资料' : '应用体验' }}<text v-if="targetId"> · {{ targetId }}</text></view>
      <text class="field-label">问题类型</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="options.map((item) => item.label)" :value="options.findIndex((item) => item.value === reason)" @change="registeredUiAction(() => { reason = options[Number($event.detail.value)]?.value || FeedbackReason.OTHER })"><view class="input picker-value"><text>{{ options.find((item) => item.value === reason)?.label }}</text><XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard>
      <text class="field-label">补充说明</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="description" aria-label="反馈说明" class="textarea" maxlength="500" placeholder="请描述你发现的问题，至少 4 个字符" /></RegisteredInputGuard>
      <text class="counter">{{ description.length }}/500</text><text class="field-help">请勿填写证件、银行卡或精确住址。</text>
      <MakeupToolButton :loading="submitting" loading-label="正在提交反馈" @tap="registeredUiAction(submit, $event)">提交反馈</MakeupToolButton>
    </view>
    <view v-else class="success surface"><view class="success__mark"><XiamiIcon name="check" :size="28"/></view><text>{{ runtimeConfig.isDemo ? '演示反馈已保存' : '反馈已提交' }}</text><text>{{ runtimeConfig.isDemo ? '本次反馈只保存在当前设备，用于演示反馈流程。' : '我们会查看并处理反馈。感谢你帮助维护公开内容。' }}</text><MakeupToolButton variant="secondary" @tap="goBack">返回上一页</MakeupToolButton></view>
  </view>
</template>

<style scoped lang="scss">
.feedback-page { padding-bottom: calc(70rpx + var(--makeup-safe-bottom)); }
.intro { margin-top: 20rpx; padding: 24rpx; display: flex; align-items: center; gap: 18rpx; }
.intro__icon { width: 64rpx; height: 64rpx; flex: none; border: 4rpx solid var(--makeup-coral); border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 800; }
.intro > view:last-child { display: flex; flex-direction: column; }
.intro > view:last-child text:first-child { font-size: 15px; font-weight: 750; }
.intro > view:last-child text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.target { min-height: 88rpx; padding: 24rpx; color: var(--makeup-secondary); font-size: 13px; }
.reason-list { display: flex; flex-direction: column; gap: 12rpx; }
.reason-list button { width: 100%; min-height: 88rpx; margin: 0; padding: 0 24rpx; border: 2rpx solid var(--makeup-border); border-radius: 22rpx; display: flex; align-items: center; gap: 18rpx; background: var(--makeup-card); color: var(--makeup-text); font-size: 13px; text-align: left; }
.radio { width: 28rpx; height: 28rpx; border: 3rpx solid var(--makeup-border); border-radius: 50%; }
.reason-list button.active { border-color: var(--makeup-coral); background: var(--makeup-sky-soft); }
.reason-list button.active .radio { border: 8rpx solid var(--makeup-coral); }
.counter { display: block; margin: 8rpx 0 24rpx; color: var(--makeup-secondary); font-size: 12px; text-align: right; }
.success { margin-top: 50rpx; padding: 50rpx 34rpx; display: flex; flex-direction: column; align-items: center; text-align: center; }
.success__mark { width: 88rpx; height: 88rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--makeup-soft); color: var(--makeup-success); font-size: 23px; }
.success > text:nth-child(2) { margin-top: 22rpx; font-size: 17px; font-weight: 800; }
.success > text:nth-child(3) { margin: 10rpx 0 30rpx; color: var(--makeup-secondary); font-size: 13px; }

.intro { padding: 24rpx 0; border: 0; border-radius: 0; background: transparent; }
.intro > view:last-child text:first-child { font-size: 16px; }
.intro > view:last-child text:last-child { font-size: 15px; margin-top: 6rpx; }
.target { min-height: 88rpx; padding: 18rpx 0; background: transparent; border: 0; border-bottom: 1rpx solid var(--makeup-border); border-radius: 0; font-size: 15px; overflow-wrap: anywhere; }
.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.success { padding: 38rpx 24rpx; }
.success__mark { background: var(--makeup-soft); }
.success > text:nth-child(3) { font-size: 15px; }

</style>

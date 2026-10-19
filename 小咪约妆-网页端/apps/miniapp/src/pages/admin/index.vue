<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { resolveImageSource } from '@/services/imageSources'
import BrandLoading from '@/components/BrandLoading.vue'
import AdminAnalytics from '@/components/AdminAnalytics.vue'
import { isRegistered } from '@/utils/authAccess'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'

import PageIntro from '@/components/PageIntro.vue'
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { FeedbackReason, FeedbackStatus, ReviewStatus, UserRole } from '@makeup-tool/contracts'
import { contentRiskFlags } from '@makeup-tool/validation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { runtimeConfig } from '@/services/api'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'

const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const tab = ref<'accounts' | 'profiles' | 'works' | 'reports'>('profiles')
const scope = ref<'pending' | 'all'>('pending')
const loading = ref(false)
const error = ref('')
const processing = ref(false)
const reviewWorks = computed(() => scope.value === 'pending' ? store.pendingWorks : [...store.pendingWorks, ...store.publicWorks].filter((item, index, list) => list.findIndex((other) => other.id === item.id) === index))
const reasonText: Record<FeedbackReason, string> = { [FeedbackReason.SEXUAL_CONTENT]: '色情内容', [FeedbackReason.GAMBLING]: '赌博或博彩', [FeedbackReason.DRUGS]: '毒品违法信息', [FeedbackReason.ILLEGAL_REDIRECT]: '未经允许外站引流', [FeedbackReason.FALSE_INFORMATION]: '虚假信息', [FeedbackReason.STOLEN_WORK]: '盗用作品', [FeedbackReason.FRAUD]: '诈骗风险', [FeedbackReason.OTHER]: '其他问题' }
const riskText = { sexual: '疑似色情', gambling: '疑似赌博', drugs: '疑似毒品', redirect: '疑似外站引导', fraud: '疑似诈骗' }
function riskLabels(text: string) { return contentRiskFlags(text).map((item) => riskText[item]).join(' / ') }
const statusText = { [ReviewStatus.DRAFT]: '草稿', [ReviewStatus.PENDING]: '审核中', [ReviewStatus.APPROVED]: '已通过', [ReviewStatus.REJECTED]: '已驳回', [ReviewStatus.HIDDEN]: '已隐藏', [ReviewStatus.DISABLED]: '已停用' }
onLoad((query) => { if (['accounts', 'profiles', 'works', 'reports'].includes(String(query?.tab))) tab.value = String(query?.tab) as typeof tab.value; if (query?.scope === 'all') scope.value = 'all' })
const load = usePrivatePageLoad({
  readyKey: () => store.signedIn && store.sessionRole === UserRole.ADMIN && store.identityVerified ? `${store.account?.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('admin'),
  load: loadData,
  refreshMs: 30_000,
  canRefresh: () => !processing.value,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    await waitForPrivateLoads([store.loadModerationQueues(), store.loadPublicCatalog()])
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '审核信息加载失败'
  } finally {
    if (!silent) loading.value = false
  }
}

async function previewWork(image: string) {
  const actor = store.account?.id
  try {
    const source = runtimeConfig.isBrowser ? await resolveImageSource(image, actor || 'guest') : image
    if (actor !== store.account?.id || store.sessionRole !== UserRole.ADMIN) return
    uni.previewImage({ urls: [source], current: source })
  } catch (cause) { uni.showToast({ title: cause instanceof Error ? cause.message : '原图暂不可访问，请重试', icon: 'none' }) }
}
async function ask(title: string, placeholder: string, callback: (reason: string) => void | Promise<void>, optional = false) {
  if (processing.value) return
  if (!store.identityVerified) { navigate('/pages/account/phone'); return }
  await confirmAction(
    () => uni.showModal({ title, editable: true, placeholderText: placeholder, confirmColor: '#AA566F' }),
    async ({ confirm, content }, isCurrent) => {
      if (!confirm) return
      const reason = String(content || '').trim()
      if (!optional && reason.length < 2) { uni.showToast({ title: '请填写处理原因', icon: 'none' }); return }
      processing.value = true
      try {
        await callback(reason || '审核通过')
        if (isCurrent()) uni.showToast({ title: '处理完成', icon: 'success' })
      } finally { processing.value = false }
    },
    (cause) => uni.showToast({ title: cause instanceof Error ? cause.message : '处理失败', icon: 'none' }),
  )
}
</script>

<template>
  <view class="page admin-page">
    <MakeupToolHeader back title="内容审核中心" /><PageIntro kicker="CONTENT REVIEW" title="内容审核" icon="shield" />
    <template v-if="store.signedIn && store.sessionRole === UserRole.ADMIN">
      <AdminAnalytics />
      <view class="admin-notice notice">{{ runtimeConfig.isDemo ? '本机演示 · 结果仅保存在当前设备' : '人工审核 · 处理保留记录' }}</view>
      <view v-if="!store.identityVerified" class="binding-alert surface"><view><text>验证本人账户后处理审核</text><text>管理身份由服务端核验。</text></view><button @tap="navigate('/pages/account/phone')">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view><view v-if="error" class="form-error"><text>{{ error }}</text><button @tap="registeredUiAction(() => { load() })">重新加载</button></view><BrandLoading v-if="loading" variant="inline" label="正在准备审核队列" /><BrandLoading v-if="processing" variant="inline" label="正在保存审核结果" />
      <view class="review-heading"><text>待处理</text><text>资料 {{ store.pendingProfiles.length }} · 作品 {{ store.pendingWorks.length }} · 举报 {{ store.pendingReports.length }}</text></view><view class="tabs"><button :class="{ active: tab === 'profiles' }" @tap="registeredUiAction(() => { tab = 'profiles' })">资料</button><button :class="{ active: tab === 'works' }" @tap="registeredUiAction(() => { tab = 'works' })">作品</button><button :class="{ active: tab === 'reports' }" @tap="registeredUiAction(() => { tab = 'reports' })">举报</button><button :class="{ active: tab === 'accounts' }" @tap="registeredUiAction(() => { tab = 'accounts' })">发布者</button></view>

      <view v-if="tab === 'accounts'" class="review-list"><view v-for="profile in store.managedPublishers" :key="profile.id" class="review-card surface"><view class="review-card__head"><CloudImage :src="profile.avatar" mode="aspectFill"/><view><text>{{ profile.displayName }}</text><text>{{ profile.areaIds.map(store.areaName).join(' / ') }} · {{ statusText[profile.status] }}</text></view></view><text class="review-card__body">{{ profile.bio }}</text><view class="review-card__actions"><button v-if="!profile.disabled" :disabled="isRegistered() && (processing)" class="danger-outline" @tap="registeredUiAction(() => { ask('停用发布者', '请填写停用原因', (reason) => store.disablePublisher(profile.id, reason)) })">禁用账号</button><text v-else class="status status--rejected">已停用</text></view></view><EmptyState v-if="!store.managedPublishers.length" title="没有发布者账号" description="完成资料创建的发布者会显示在这里。" /></view>

      <view v-if="tab === 'profiles'" class="review-list"><view v-for="profile in store.pendingProfiles" :key="profile.id" class="review-card surface"><view class="review-card__head"><CloudImage :src="profile.avatar" mode="aspectFill"/><view><text>{{ profile.displayName }}</text><text>{{ profile.areaIds.map(store.areaName).join(' / ') }} · {{ profile.styles.join(' / ') }}</text></view></view><text class="review-card__body">{{ profile.bio }}</text><view class="review-card__actions"><button :disabled="isRegistered() && (processing)" @tap="registeredUiAction(() => { ask('通过资料', '可填写审核备注', (reason) => store.reviewProfile(profile.id, ReviewStatus.APPROVED, reason), true) })">通过</button><button :disabled="isRegistered() && (processing)" class="danger" @tap="registeredUiAction(() => { ask('驳回资料', '请填写可执行的驳回原因', (reason) => store.reviewProfile(profile.id, ReviewStatus.REJECTED, reason)) })">驳回</button><button :disabled="isRegistered() && (processing)" class="danger-outline" @tap="registeredUiAction(() => { ask('停用发布者', '请填写停用原因', (reason) => store.disablePublisher(profile.id, reason)) })">停用</button></view></view><EmptyState v-if="!store.pendingProfiles.length" title="没有待审核资料" description="新提交的发布者资料会显示在这里。" /></view>

      <view v-if="tab === 'works'" class="segment-tabs"><button :class="{ active: scope === 'pending' }" @tap="registeredUiAction(() => { scope = 'pending' })">待审核作品</button><button :class="{ active: scope === 'all' }" @tap="registeredUiAction(() => { scope = 'all' })">公开内容巡查</button></view><view v-if="tab === 'works'" class="notice">文字关键词仅供人工核查，移除内容后会保留必要审核记录。</view><view v-if="tab === 'works'" class="review-list"><view v-for="work in reviewWorks" :key="work.id" class="review-card surface"><button class="review-photo" aria-label="查看作品原图" @tap="registeredUiAction(() => { previewWork(work.image) })"><CloudImage class="review-card__work" :src="work.image" mode="aspectFill"/><view class="review-photo__label"><XiamiIcon name="image" :size="16"/><text>查看原图</text></view></button><text class="review-card__title">{{ work.title }}</text><text class="review-card__body">{{ work.description }}</text><text v-if="riskLabels(work.title + ' ' + work.description)" class="review-card__risk">{{ riskLabels(work.title + ' ' + work.description) }} · 需人工核查</text><text class="review-card__meta">{{ work.style }} · {{ work.scene }} · {{ store.areaName(work.areaId) }} · 展示权已确认：{{ work.rightsConfirmed ? '是' : '否' }}</text><view class="review-card__actions"><button v-if="work.status === ReviewStatus.PENDING" :disabled="isRegistered() && (processing)" @tap="registeredUiAction(() => { ask('通过作品', '可填写审核备注', (reason) => store.reviewWork(work.id, ReviewStatus.APPROVED, reason), true) })">通过</button><button v-if="work.status === ReviewStatus.PENDING" :disabled="isRegistered() && (processing)" class="danger" @tap="registeredUiAction(() => { ask('驳回作品', '请填写驳回原因', (reason) => store.reviewWork(work.id, ReviewStatus.REJECTED, reason)) })">驳回</button><button :disabled="isRegistered() && (processing)" class="danger-outline" @tap="registeredUiAction(() => { ask('隐藏作品', '请填写隐藏原因', (reason) => store.reviewWork(work.id, ReviewStatus.HIDDEN, reason)) })">下架</button><button :disabled="isRegistered() && (processing)" class="danger-outline" @tap="registeredUiAction(() => { ask('移除作品并保留审核记录', '请填写移除原因', (reason) => store.removeModeratedWork(work.id, reason)) })">移除作品</button></view></view><EmptyState v-if="!reviewWorks.length" title="没有待审核作品" description="发布者提交的作品会显示在这里。" /></view>

      <view v-if="tab === 'reports'" class="review-list"><view v-for="report in store.pendingReports" :key="report.id" class="review-card surface"><text class="review-card__title">{{ report.targetType === 'WORK' ? '作品举报' : report.targetType === 'ARTIST' ? '资料举报' : '应用反馈' }} · {{ report.targetId || '平台' }}</text><text class="review-card__meta">原因：{{ reasonText[report.reason] }}</text><text class="review-card__body">{{ report.description || '未填写补充说明' }}</text><view class="review-card__actions"><button :disabled="isRegistered() && (processing)" @tap="registeredUiAction(() => { ask('解决举报', '填写处理说明', (reason) => store.handleReport(report.id, FeedbackStatus.RESOLVED, reason)) })">已解决</button><button :disabled="isRegistered() && (processing)" class="danger-outline" @tap="registeredUiAction(() => { ask('忽略举报', '填写忽略原因', (reason) => store.handleReport(report.id, FeedbackStatus.IGNORED, reason)) })">忽略</button></view></view><EmptyState v-if="!store.pendingReports.length" title="没有待处理举报" description="消费者与化妆师提交的反馈会显示在这里。" /></view>
    </template>
    <EmptyState v-else title="没有审核权限" description="仅对平台授权的管理账户开放。" />
  </view>
</template>

<style scoped lang="scss">
.admin-page { padding-bottom: calc(70rpx + var(--makeup-safe-bottom)); }
.admin-notice { margin-top: 20rpx; }
.tabs { margin: 24rpx 0; padding: 8rpx; border-radius: 24rpx; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8rpx; background: var(--makeup-sky-soft); }
.tabs button { min-height: 76rpx; margin: 0; padding: 0; border-radius: 19rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
.tabs button.active { background: var(--makeup-card); color: var(--makeup-text); font-weight: 750; }
.review-list { display: flex; flex-direction: column; gap: 18rpx; }
.review-card { padding: 24rpx; }
.review-card__head { display: flex; align-items: center; gap: 18rpx; }
.review-card__head image { width: 104rpx; height: 104rpx; border-radius: 24rpx; }
.review-card__head view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.review-card__head view text:first-child, .review-card__title { font-size: 15px; font-weight: 750; }
.review-card__head view text:last-child, .review-card__meta { color: var(--makeup-secondary); font-size: 12px; }
.review-card__risk { display: block; margin-top: 14rpx; padding: 16rpx; border-radius: 16rpx; background: var(--makeup-soft); color: var(--makeup-error); font-size: 12px; }
.review-card__body { display: block; margin-top: 14rpx; color: var(--makeup-secondary); font-size: 13px; }
.review-card__meta { display: block; margin-top: 10rpx; }
.review-card__work { width: 100%; height: 340rpx; border-radius: 24rpx; }
.review-card__title { display: block; margin-top: 14rpx; }
.review-card__actions { margin-top: 22rpx; display: flex; flex-wrap: wrap; gap: 10rpx; }
.review-card__actions button { min-height: 76rpx; margin: 0; padding: 0 24rpx; border-radius: 20rpx; background: var(--makeup-text); color: #fff; font-size: 13px; }
.review-card__actions button.danger { background: var(--makeup-error); }
.review-card__actions button.danger-outline { border: 2rpx solid var(--makeup-error); background: var(--makeup-card); color: var(--makeup-error); }

.admin-notice { margin: 16rpx 0; padding: 0; border: 0; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
.review-heading { margin: 24rpx 0 20rpx; display: flex; flex-direction: column; gap: 10rpx; }
.review-heading > text:first-child { font-size: 18px; font-weight: 700; }
.review-heading > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.tabs { margin: 0 0 24rpx; padding: 0; border-radius: 0; border-bottom: 1rpx solid var(--makeup-border); gap: 0; background: transparent; }
.tabs button { min-height: 96rpx; border-radius: 0; font-size: 15px; }
.tabs button.active { border-bottom: 3rpx solid var(--makeup-primary); background: transparent; color: var(--makeup-primary); }
.review-list { gap: 0; }
.review-card { padding: 24rpx 0; border: 0; border-bottom: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; }
.review-card__head image { width: 88rpx; height: 104rpx; border-radius: 8rpx; }
.review-card__head view text:last-child, .review-card__meta { font-size: 13px; }
.review-card__body { font-size: 15px; line-height: 1.65; }
.review-card__risk { border-radius: 8rpx; font-size: 13px; }
.review-photo { width: 100%; margin: 0; padding: 0; position: relative; display: block; background: transparent; border-radius: 8rpx; }
.review-card__work { width: 100%; height: 280rpx; display: block; border-radius: 8rpx; }
.review-photo__label { position: absolute; bottom: 12rpx; right: 12rpx; min-height: 72rpx; padding: 12rpx 18rpx; display: flex; align-items: center; gap: 8rpx; border-radius: 8rpx; background: var(--makeup-card); color: var(--makeup-primary); font-size: 13px; }
.review-card__actions { margin-top: 18rpx; gap: 10rpx; }
.review-card__actions button { min-height: 88rpx; padding: 0 18rpx; border-radius: 10rpx; font-size: 15px; background: var(--makeup-primary); }
.review-card__actions button.danger { background: transparent; color: var(--makeup-error); border: 1rpx solid var(--makeup-border); }
.review-card__actions button.danger-outline { background: transparent; border-color: var(--makeup-border); }

</style>

<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import AdminAnalytics from '@/components/AdminAnalytics.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import InfoNote from '@/components/InfoNote.vue'
import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { AccountStatus, CampaignStatus, UserRole, type Campaign, type CampaignInput } from '@makeup-tool/contracts'
import { contentRiskFlags } from '@makeup-tool/validation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaPicker from '@/components/CampusAreaPicker.vue'
import PortalEntry from '@/components/PortalEntry.vue'
import { localDate } from '@/components/bookingPresentation'
import { runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'
const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const tab = ref<'monitor' | 'accounts' | 'campaigns'>('monitor')
const loading = ref(false)
const saving = ref(false)
const managingId = ref('')
const showEditor = ref(false)
const showPolicy = ref(false)
const showAssignment = ref(false)
const riskOnly = ref(false)
const error = ref('')
const search = ref('')
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.ADMIN)
const roleText = { [UserRole.CONSUMER]: '消费者', [UserRole.PUBLISHER]: '化妆师', [UserRole.ADMIN]: '管理团队' }
const campaignText = { [CampaignStatus.DRAFT]: '草稿', [CampaignStatus.PUBLISHED]: '已发布', [CampaignStatus.CLOSED]: '已结束' }
const riskText = { sexual: '疑似色情', gambling: '疑似赌博', drugs: '疑似毒品', redirect: '疑似外站引导', fraud: '疑似诈骗' }
const flaggedWorks = computed(() => [...store.publicWorks, ...store.pendingWorks].filter((item, index, list) => list.findIndex((other) => other.id === item.id) === index).map((item) => ({ ...item, flags: contentRiskFlags(`${item.title} ${item.description} ${item.tags.join(' ')}`) })).filter((item) => item.flags.length))
const accounts = computed(() => store.managedAccounts.filter((item) => (!riskOnly.value || item.riskLabels.length || !item.phoneBound && !item.emailBound) && `${item.displayName || ''} ${item.id} ${item.phoneMasked || ''} ${item.emailMasked || ''}`.toLowerCase().includes(search.value.toLowerCase())))
function accountDate(value?: string) { if (!value) return '暂无记录'; const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '暂无记录' }
onLoad((query) => { if (['monitor', 'accounts', 'campaigns'].includes(String(query?.tab))) tab.value = String(query?.tab) as typeof tab.value })
const emptyCampaign = (): CampaignInput => ({ title: '', areaId: store.activeAreaId, scene: '', date: localDate(new Date()), people: 20, description: '', sponsorName: '', isSponsored: false, status: CampaignStatus.DRAFT, assignedArtistIds: [] })
const form = reactive<CampaignInput>(emptyCampaign())
useAccountDraftReset(() => store.account, () => {
  for (const key of Object.keys(form)) delete (form as unknown as Record<string, unknown>)[key]
  Object.assign(form, emptyCampaign()); showEditor.value = false; showAssignment.value = false; showPolicy.value = false; search.value = ''; riskOnly.value = false; error.value = ''; saving.value = false; loading.value = false
})
const eligible = computed(() => store.publicArtists.filter((item) => item.areaIds.includes(form.areaId)))
function setRiskOnly(event: unknown) { riskOnly.value = Boolean((event as { detail: { value: boolean } }).detail.value) }
function setSponsored(event: unknown) { form.isSponsored = Boolean((event as { detail: { value: boolean } }).detail.value) }
const load = usePrivatePageLoad({
  readyKey: () => allowed.value && store.identityVerified ? `${store.account?.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('admin'),
  load: loadData,
  refreshMs: 30_000,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    await waitForPrivateLoads([store.loadOperations(), store.loadModerationQueues(), store.loadPublicCatalog()])
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '部分管理数据未加载'
  } finally {
    if (!silent) loading.value = false
  }
}
function newCampaign() { delete form.id; Object.assign(form, emptyCampaign()); showEditor.value = true; showAssignment.value = false; error.value = '' }
function editCampaign(item: Campaign) { Object.assign(form, { ...item, assignedArtistIds: [...item.assignedArtistIds] }); showEditor.value = true; error.value = '' }
function toggleArtist(id: string) { form.assignedArtistIds = form.assignedArtistIds.includes(id) ? form.assignedArtistIds.filter((item) => item !== id) : [...form.assignedArtistIds, id] }
async function saveCampaign() { if (saving.value) return; if (!store.identityVerified) { navigate('/pages/account/phone'); return }; const isCurrent = captureAccountDraftSession(store); saving.value = true; error.value = ''; try { await store.saveCampaign({ ...form, assignedArtistIds: [...form.assignedArtistIds] }); if (!isCurrent()) return; showEditor.value = false; uni.showToast({ title: '活动已保存', icon: 'success' }) } catch (cause) { if (isCurrent()) error.value = cause instanceof Error ? cause.message : '活动保存失败' } finally { if (isCurrent()) saving.value = false } }
async function manageAccount(id: string, status: AccountStatus) {
  await confirmAction(
    () => uni.showModal({ title: status === AccountStatus.DISABLED ? '停用这个账户？' : '恢复这个账户？', editable: true, placeholderText: '填写核查结论和处理原因', confirmText: '确认处理' }),
    async (result) => {
      if (!result.confirm) return
      const reason = String(result.content || '').trim()
      if (reason.length < 2) { error.value = '请填写处理原因。'; return }
      managingId.value = id
      try { await store.updateAccount(id, status, reason) }
      finally { managingId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '处理失败' },
  )
}
</script>
<template>
  <view class="page operations-page"><MakeupToolHeader back title="管理团队工作台"/><PageIntro kicker="TEAM OPERATIONS" title="审核与活动" icon="briefcase" /><PortalEntry active="admin"/><EmptyState v-if="!allowed" title="需要管理团队权限" description="仅对平台授权且已验证手机号的管理账户开放。"/><template v-else><view class="operations-heading"><view><text>{{ runtimeConfig.isDemo ? '本机演示工作区' : '管理操作会保留记录' }}</text></view><button aria-label="展开管理规则" @tap="registeredUiAction(() => { showPolicy = !showPolicy })"><XiamiIcon name="help" :size="22"/></button></view><view v-if="showPolicy" class="notice">{{ runtimeConfig.isDemo ? '管理处理只影响当前设备。' : '账号、内容与活动处理会保留管理记录。' }} 合法公开微信联络是预约流程的一部分，任意外站引流需人工核查。关键词仅作线索，需要核对图片、真实行为与语境。</view><AdminAnalytics /><view class="segment-tabs segment-tabs--three"><button :class="{ active: tab === 'monitor' }" @tap="registeredUiAction(() => { tab = 'monitor' })">内容巡查</button><button :class="{ active: tab === 'accounts' }" @tap="registeredUiAction(() => { tab = 'accounts' })">账户治理</button><button :class="{ active: tab === 'campaigns' }" @tap="registeredUiAction(() => { tab = 'campaigns' })">活动与广告</button></view><view v-if="!store.identityVerified" class="binding-alert surface"><view><text>管理操作也需验证本人账户</text><text>完成验证后加载账户与管理数据。</text></view><button @tap="navigate('/pages/account/phone')">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view><view v-if="error" class="form-error"><text>{{ error }}</text><button @tap="registeredUiAction(() => { load() })">重新加载</button></view><BrandLoading v-if="loading" variant="inline" label="正在准备管理信息" />
    <template v-if="tab === 'monitor'"><view class="operations-metrics"><button @tap="registeredUiAction(() => { navigate('/pages/admin/index', { tab: 'profiles' }) })"><text>{{ store.pendingWorks.length + store.pendingProfiles.length }}</text><text>待审核内容</text></button><button @tap="registeredUiAction(() => { navigate('/pages/admin/index', { tab: 'reports' }) })"><text>{{ store.pendingReports.length }}</text><text>待处理举报</text></button><view><text>{{ flaggedWorks.length }}</text><text>关键词线索</text></view></view><MakeupToolButton @tap="registeredUiAction(() => { navigate('/pages/admin/index') })">处理内容审核</MakeupToolButton><view class="section-heading"><text class="section-heading__title">巡查线索</text></view><InfoNote title="巡查说明">关键词仅提供人工巡查线索，可能误报或漏报，不代表违法结论。图片、账号真实性和具体语境仍需管理团队核查。</InfoNote><view class="stack monitor-list"><button v-for="item in flaggedWorks" :key="item.id" class="risk-work surface" @tap="registeredUiAction(() => { navigate('/pages/admin/index', { tab: 'works', scope: 'all' }) })"><CloudImage :src="item.image" mode="aspectFill"/><view><text>{{ item.title }}</text><text>{{ item.flags.map((flag) => riskText[flag]).join(' / ') }}</text><text>查看并人工处理</text></view></button></view><EmptyState v-if="!flaggedWorks.length" title="暂无关键词线索" description="仍需巡查作品与处理举报。"/></template>
    <template v-else-if="tab === 'accounts'"><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="search" class="input" maxlength="60" aria-label="搜索账户" placeholder="搜索昵称、编号、邮箱或号码"/></RegisteredInputGuard><view class="account-filter"><text>只看待核查线索</text><RegisteredInputGuard kind="switch"><switch :disabled="!isRegistered()" :checked="riskOnly" color="#AA566F" @change="registeredUiAction(setRiskOnly, $event)"/></RegisteredInputGuard></view><InfoNote title="账户处理须知">无作品、近期未登录或未完成绑定只是核查线索。请核实身份和行为后决定是否停用，不自动判定空壳或诈骗。</InfoNote><view class="stack account-list"><view v-for="item in accounts" :key="item.id" class="managed-account surface"><view class="managed-account__head"><view class="record-identity"><XiamiIcon name="user" :size="26"/><text>{{ item.displayName || '未填写展示名称' }}</text></view><text>{{ roleText[item.role] }}</text></view><text class="managed-account__id">{{ item.id }}</text><view class="account-facts"><text>微信 {{ item.wechatBound ? '已关联' : '未关联' }}</text><text>邮箱 {{ item.emailBound ? item.emailMasked || '已验证' : '未绑定' }}</text><text>手机号 {{ item.phoneBound ? item.phoneMasked || '已绑定' : '未绑定' }}</text><text>{{ item.workCount }} 个作品</text><text>{{ item.status === AccountStatus.ACTIVE ? '正常' : '已停用' }}</text></view><text class="field-help">注册 {{ accountDate(item.createdAt) }} · 最近登录 {{ accountDate(item.lastLoginAt) }}</text><view v-if="item.riskLabels.length" class="risk-labels"><text v-for="label in item.riskLabels" :key="label">{{ label }}</text></view><text v-if="item.disabledReason" class="field-help">处理原因：{{ item.disabledReason }}</text><BrandLoading v-if="managingId === item.id" variant="inline" label="正在更新账户状态" /><button v-if="item.id !== store.account?.id" :disabled="isRegistered() && Boolean(managingId)" :class="{ danger: item.status === AccountStatus.ACTIVE }" @tap="registeredUiAction(() => { manageAccount(item.id, item.status === AccountStatus.ACTIVE ? AccountStatus.DISABLED : AccountStatus.ACTIVE) })">{{ item.status === AccountStatus.ACTIVE ? '停用账户' : '恢复账户' }}</button><text v-else class="field-help">当前管理账户</text></view></view><EmptyState v-if="!loading && !accounts.length" title="没有符合条件的账户" description="可以关闭线索筛选，或调整搜索条件。"/></template>
    <template v-else><view v-if="!showEditor" class="campaign-toolbar"><text>活动资源调配</text><button @tap="registeredUiAction(newCampaign, $event)"><XiamiIcon name="plus" tone="white" :size="18"/>创建活动</button></view><InfoNote title="活动与排班须知">先登记活动需求并邀请合适的化妆师，再与双方协商具体排班。资源分配不会自动接受预约或锁定化妆师档期。广告须明确标注赞助方。</InfoNote><view v-if="showEditor" class="campaign-editor surface"><view class="form-heading"><text>{{ form.id ? '编辑活动' : '新建活动' }}</text><button :disabled="isRegistered() && (saving)" @tap="registeredUiAction(() => { showEditor = false })">收起</button></view><text class="field-label">活动标题 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.title" class="input" maxlength="60" aria-label="活动标题" placeholder="例如：毕业晚会团体妆造"/></RegisteredInputGuard><view class="form-columns"><view><text class="field-label">地区 *</text><CampusAreaPicker :areas="store.config.areas" :model-value="form.areaId" :disabled="saving" @select="registeredUiAction((id) => { form.areaId = id }, $event)" /></view><view><text class="field-label">服务场景 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="store.config.sceneTags" @change="registeredUiAction(() => { form.scene = store.config.sceneTags[Number($event.detail.value)] || '' })"><view class="input picker-value">{{ form.scene || '请选择' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view><text class="field-label">活动日期 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" mode="date" :value="form.date" @change="registeredUiAction(() => { form.date = $event.detail.value })"><view class="input picker-value">{{ form.date }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard><view class="form-columns"><view><text class="field-label">计划人数 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="form.people" class="input" type="number" maxlength="5" aria-label="活动计划人数"/></RegisteredInputGuard></view><view><text class="field-label">每人参考预算</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="form.budgetPerPerson" class="input" type="digit" maxlength="6" aria-label="活动每人参考预算" placeholder="未确定可留空"/></RegisteredInputGuard></view></view><text class="field-label">活动与服务说明 *</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.description" class="textarea" maxlength="1000" aria-label="活动说明" placeholder="说明活动地点范围、服务内容、预计人数与联络安排"/></RegisteredInputGuard><view class="account-filter"><text>赞助广告内容</text><RegisteredInputGuard kind="switch"><switch :disabled="!isRegistered()" :checked="form.isSponsored" color="#AA566F" @change="registeredUiAction(setSponsored, $event)"/></RegisteredInputGuard></view><text v-if="form.isSponsored" class="field-label">赞助方名称 *</text><RegisteredInputGuard kind="input" v-if="form.isSponsored"><input :disabled="!isRegistered()"  v-model="form.sponsorName" class="input" maxlength="80" aria-label="赞助方名称" placeholder="会在公开页面标注"/></RegisteredInputGuard><text class="field-label">资源邀请 · 已选择 {{ form.assignedArtistIds.length }} 位</text><text class="field-help">仅分配已公开且可提供本地区服务的化妆师；服务内容、可用档期和人数需再次确认。</text><button class="assignment-toggle" @tap="registeredUiAction(() => { showAssignment = !showAssignment })"><view><text>{{ showAssignment ? '收起邀请对象' : '选择邀请对象' }}</text><text>{{ form.assignedArtistIds.length }} 位已选 · {{ eligible.length }} 位可邀请</text></view><XiamiIcon :name="showAssignment ? 'close' : 'chevron-down'" :size="16"/></button><view v-if="showAssignment" class="assignment-options"><button v-for="artist in eligible" :key="artist.id" :class="{ selected: form.assignedArtistIds.includes(artist.id) }" @tap="registeredUiAction(() => { toggleArtist(artist.id) })"><CloudImage :src="artist.avatar" mode="aspectFill"/><view><text>{{ artist.displayName }}</text><text>{{ artist.scenes.join(' / ') }}</text></view><view class="assignment-state"><XiamiIcon :name="form.assignedArtistIds.includes(artist.id) ? 'check' : 'plus'" :size="16"/><text>{{ form.assignedArtistIds.includes(artist.id) ? '已选' : '邀请' }}</text></view></button></view><text v-if="!eligible.length" class="field-help">本地区暂无已公开化妆师，可先保存活动草稿。</text><text class="field-label">发布状态</text><view class="chips"><button v-for="status in Object.values(CampaignStatus)" :key="status" class="chip" :class="{ 'chip--active': form.status === status }" @tap="registeredUiAction(() => { form.status = status })">{{ campaignText[status] }}</button></view><text v-if="error" class="form-error">{{ error }}</text><MakeupToolButton :loading="saving" loading-label="正在保存活动" @tap="registeredUiAction(saveCampaign, $event)">保存活动</MakeupToolButton></view><view v-if="!showEditor" class="stack campaign-list"><view v-for="item in store.campaigns" :key="item.id" class="campaign-card surface"><view><text>{{ item.isSponsored ? '广告 · 赞助内容' : '活动资源' }}</text><text class="status">{{ campaignText[item.status] }}</text></view><text class="campaign-card__title">{{ item.title }}</text><text>{{ item.date }} · {{ store.areaName(item.areaId) }} · {{ item.people }} 人</text><text>资源邀请：{{ item.assignedArtistIds.length }} 位化妆师</text><text v-if="item.isSponsored">赞助方：{{ item.sponsorName }}</text><view class="campaign-actions"><button @tap="registeredUiAction(() => { editCampaign(item) })">编辑与调配</button><button v-if="item.status === CampaignStatus.PUBLISHED" @tap="registeredUiAction(() => { navigate('/pages/campaign/index', { id: item.id }) })">查看公开页</button></view></view></view><EmptyState v-if="!loading && !store.campaigns.length && !showEditor" title="还没有活动计划" description="新建活动，再邀请合适的化妆师。" action="创建活动" @action="registeredUiAction(newCampaign, $event)"/></template>
    </template></view>
</template>
<style scoped lang="scss">
.operations-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12rpx; margin-bottom: 24rpx; }
.operations-metrics > view { padding: 22rpx 8rpx; display: flex; flex-direction: column; text-align: center; }
.operations-metrics > view > text:first-child { font-size: 20px; font-weight: 750; }
.operations-metrics > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.monitor-list, .account-list, .campaign-list { margin-top: 20rpx; }
.risk-work { width: 100%; margin: 0; padding: 20rpx; display: flex; align-items: center; gap: 20rpx; text-align: left; color: var(--makeup-text); }
.risk-work > image { width: 114rpx; height: 144rpx; border-radius: 18rpx; flex: none; }
.risk-work > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.risk-work > view > text:first-child { font-size: 13px; font-weight: 700; }
.risk-work > view > text:nth-child(2) { color: var(--makeup-error); font-size: 12px; }
.risk-work > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.account-filter { margin: 20rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 18rpx; font-size: 13px; }
.managed-account { padding: 24rpx; }
.managed-account__head { display: flex; justify-content: space-between; gap: 12rpx; }
.managed-account__head > text:first-child { font-size: 15px; font-weight: 750; }
.managed-account__head > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.managed-account__id { display: block; margin-top: 4rpx; color: var(--makeup-secondary); font-size: 12px; overflow-wrap: anywhere; }
.account-facts, .risk-labels { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 14rpx; font-size: 12px; }
.account-facts > text { max-width: 100%; overflow-wrap: anywhere; padding: 6rpx 12rpx; border-radius: 12rpx; background: var(--makeup-sky-soft); }
.risk-labels > text { color: var(--makeup-error); }
.managed-account > button { width: 100%; min-height: 76rpx; margin: 22rpx 0 0; padding: 14rpx; border: 2rpx solid var(--makeup-border); border-radius: 18rpx; background: transparent; color: var(--makeup-sage-deep); font-size: 12px; }
.managed-account > button.danger { border-color: var(--makeup-error); color: var(--makeup-error); }
.campaign-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin-bottom: 20rpx; }
.campaign-toolbar > text { font-size: 15px; font-weight: 750; }
.campaign-toolbar > button { min-height: 76rpx; margin: 0; padding: 14rpx 24rpx; border-radius: 18rpx; background: var(--makeup-sage-deep); color: #fff; font-size: 13px; }
.campaign-editor { padding: 24rpx; margin-top: 24rpx; }
.assignment-options { display: flex; flex-direction: column; gap: 12rpx; margin-bottom: 24rpx; }
.assignment-options button { width: 100%; min-height: 108rpx; margin: 0; padding: 16rpx; border: 2rpx solid var(--makeup-border); border-radius: 18rpx; display: flex; align-items: center; gap: 14rpx; background: var(--makeup-card); color: var(--makeup-text); text-align: left; }
.assignment-options button.selected { border-color: var(--makeup-sage-deep); background: var(--makeup-soft); }
.assignment-options button > image { width: 68rpx; height: 68rpx; border-radius: 16rpx; }
.assignment-options button > view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.assignment-options button > view > text:first-child { font-size: 13px; font-weight: 700; }
.assignment-options button > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.assignment-options button > text { font-size: 12px; }
.campaign-card { padding: 26rpx; }
.campaign-card > view:first-child { display: flex; justify-content: space-between; align-items: center; gap: 14rpx; color: var(--makeup-secondary); font-size: 12px; }
.campaign-card > text { display: block; color: var(--makeup-secondary); font-size: 12px; margin-top: 8rpx; }
.campaign-card > text.campaign-card__title { color: var(--makeup-text); font-size: 15px; font-weight: 750; margin-top: 18rpx; }
.campaign-actions { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 22rpx; }
.campaign-actions button { min-height: 76rpx; margin: 0; padding: 14rpx 20rpx; border-radius: 18rpx; background: var(--makeup-sky-soft); color: var(--makeup-sage-deep); font-size: 12px; }

.operations-heading { display: flex; align-items: center; gap: 16rpx; margin: 24rpx 0; }
.operations-heading > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10rpx; }
.operations-heading > view > text:first-child { font-size: 18px; font-weight: 700; }
.operations-heading > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.operations-heading > button { min-width: 88rpx; min-height: 88rpx; margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; }
.operations-metrics { padding: 20rpx 0 26rpx; margin-bottom: 22rpx; border-bottom: 1rpx solid var(--makeup-border); gap: 0; }
.operations-metrics > view, .operations-metrics > button { min-height: 104rpx; margin: 0; padding: 0 10rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; background: transparent; color: var(--makeup-text); }
.operations-metrics > button > text:first-child, .operations-metrics > view > text:first-child { font-size: 23px; font-weight: 700; }
.operations-metrics > button > text:last-child, .operations-metrics > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.risk-work { padding: 20rpx 0; border: 0; border-radius: 0; border-bottom: 1rpx solid var(--makeup-border); background: transparent; }
.risk-work > image { width: 112rpx; height: 140rpx; border-radius: 8rpx; }
.risk-work > view > text:first-child { font-size: 15px; }
.risk-work > view > text:nth-child(2), .risk-work > view > text:last-child { font-size: 13px; }
.account-filter { font-size: 15px; }
.managed-account { padding: 24rpx 0; border: 0; border-bottom: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; }
.managed-account__head { align-items: center; }
.managed-account__head > text:first-child { font-size: 16px; }
.managed-account__head > text:last-child { font-size: 13px; }
.managed-account__id { font-size: 13px; }
.account-facts, .risk-labels { font-size: 13px; }
.account-facts > text { max-width: 100%; overflow-wrap: anywhere; padding: 0; background: transparent; }
.managed-account > button { min-height: 88rpx; margin-top: 16rpx; border-width: 1rpx; border-radius: 10rpx; font-size: 15px; }
.campaign-toolbar > button { min-height: 88rpx; display: flex; align-items: center; gap: 8rpx; border-radius: 10rpx; font-size: 15px; }
.campaign-editor { padding: 0; margin-top: 24rpx; border: 0; border-radius: 0; background: transparent; }
.assignment-toggle { width: 100%; min-height: 106rpx; margin: 16rpx 0 20rpx; padding: 18rpx 20rpx; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; border: 1rpx solid var(--makeup-border); border-radius: 12rpx; background: var(--makeup-card); color: var(--makeup-text); text-align: left; }
.assignment-toggle > view { display: flex; flex-direction: column; gap: 6rpx; }
.assignment-toggle > view > text:first-child { font-size: 15px; }
.assignment-toggle > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.assignment-options button { border-width: 1rpx; border-radius: 10rpx; }
.assignment-options button > image { width: 72rpx; height: 88rpx; border-radius: 8rpx; }
.assignment-options button > view > text:first-child { font-size: 15px; }
.assignment-options button > view > text:last-child { font-size: 13px; }
.assignment-options button > text { font-size: 13px; }
.campaign-card { padding: 24rpx 0; border: 0; border-bottom: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; }
.campaign-card > view:first-child { font-size: 13px; }
.campaign-card > text { font-size: 15px; }
.campaign-card > text.campaign-card__title { font-size: 17px; }
.campaign-actions { margin-top: 18rpx; }
.campaign-actions button { min-height: 88rpx; font-size: 15px; border-radius: 10rpx; }

.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.assignment-state { flex: none; display: flex; align-items: center; gap: 6px; color: var(--makeup-primary); font-size: 13px; }
.assignment-options button > .assignment-state { flex: none; min-width: 44px; flex-direction: row; justify-content: flex-end; }
.operations-heading { margin: 8rpx 0 24rpx; } .operations-heading > view > text:first-child { font-size: 13px; color: var(--makeup-secondary); }
.record-identity { display: flex; align-items: center; gap: 20rpx; min-width: 0; font-size: 16px; font-weight: 600; } .record-identity > text { min-width: 0; overflow-wrap: anywhere; }
</style>

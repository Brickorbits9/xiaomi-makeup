<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref, watch } from 'vue'
import { onHide, onLoad } from '@dcloudio/uni-app'
import { buildMakeupSchedule, rankMakeupCandidates, rankMakeupScheduleCandidates, bookingCalendarDate, toBookingInstant } from '@makeup-tool/validation'
import { bookingTime } from '@/components/bookingPresentation'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { saveConfirmedDemand, type DemandSelection } from '@/utils/demandHandoff'
import type { AssistantStatus, DemandParseResult, LegalConsentReceipt, MakeupDemand, MatchFeedbackReason, PublicAvailabilitySnapshot } from '@makeup-tool/contracts'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaPicker from '@/components/CampusAreaPicker.vue'
import MatchCandidateCard from '@/components/MatchCandidateCard.vue'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import LegalConsentDialog from '@/components/LegalConsentDialog.vue'
import { assertActiveLegalConsent, getAssistantStatus, runtimeConfig, withdrawLegalConsent } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'

const store = useMakeupToolStore()
const text = ref('')
const useAi = ref(false)
const legalOpen = ref(false)
const aiReceipt = ref<LegalConsentReceipt>()
const pendingParse = ref(false)
const pendingWithdrawal = ref('')
const withdrawing = ref(false)
const showDemand = ref(false)
const showDetails = ref(false)
const showAssistantInfo = ref(false)
const showFeedback = ref(false)
const status = ref<AssistantStatus>({ configured: false, mode: 'rules' })
const statusLoading = ref(true)
const statusError = ref(false)
const parsing = ref(false)
const parsed = ref<DemandParseResult>()
const notice = ref('')
const confirmed = ref(false)
const availabilitySnapshot = ref<PublicAvailabilitySnapshot>()
const checkingAvailability = ref(false)
const availabilityError = ref('')
let requestRevision = 0
let parseRevision = 0
const sessionId = ref(newSessionId())
const feedbackSelections = ref<Record<string, 'suitable' | 'not_suitable'>>({})
const contactSelections = ref<Record<string, boolean>>({})
const demand = reactive<MakeupDemand>(emptyDemand())
const enabledAreas = computed(() => store.config.areas.filter((area) => area.enabled))
const scenes = computed(() => ['请选择场景', ...store.config.sceneTags])
const styles = computed(() => ['不限风格', ...store.config.styleTags])
const hairOptions = ['待确认', '需要发型', '只需妆面']
const onSiteOptions = ['待确认', '需要上门', '无需上门']
const validationNotice = computed(() => {
  if (!enabledAreas.value.some((area) => area.id === demand.areaId)) return '请确认服务地区'
  if (!store.config.sceneTags.includes(demand.scene)) return '请确认服务场景'
  if (!Number.isInteger(demand.people) || demand.people < 1 || demand.people > 100) return '人数请填写 1—100 的整数'
  if (demand.budgetPerPerson !== undefined && (!Number.isFinite(demand.budgetPerPerson) || demand.budgetPerPerson < 0 || demand.budgetPerPerson > 100000)) return '每人预算请填写 0—100000 元，或留空'
  if (demand.date)
  {
    try
    {
      const date = toBookingInstant(demand.date, '00:00')
      const today = bookingCalendarDate(new Date().toISOString())
      if (demand.date < today || Date.parse(date) > Date.now() + 180 * 86400000) return '日期请选择今天至未来 180 天以内'
    }
    catch { return '请选择有效的日期' }
  }
  if (demand.finishTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(demand.finishTime)) return '请选择有效的最晚完成时间'
  return ''
})
const rawCandidates = computed(() => confirmed.value && !validationNotice.value ? store.matchCandidates(demand.people > 1 ? { ...demand, people: 1 } : demand) : [])
const scheduleCandidates = computed(() => confirmed.value && !validationNotice.value ? rankMakeupScheduleCandidates(demand, { config: store.config, artists: store.publicArtists, works: store.publicWorks }, store.account?.personalProfile?.gender) : [])
const scheduleCatalog = computed(() => ({ config: store.config, artists: store.publicArtists.filter((artist) => scheduleCandidates.value.some((candidate) => candidate.artistId === artist.id)), works: store.publicWorks }))
const schedule = computed(() => confirmed.value ? buildMakeupSchedule(demand, scheduleCatalog.value, availabilitySnapshot.value, { windowStartTime: '06:00', bufferMinutes: 15 }, store.account?.personalProfile?.gender) : undefined)
const candidates = computed(() => rawCandidates.value.flatMap((candidate) =>
{
  if (!availabilitySnapshot.value || !demand.date || !demand.finishTime) return [candidate]
  const artist = store.getPublicArtist(candidate.artistId)
  if (!artist) return []
  const candidateDemand = demand.people > 1 ? { ...demand, people: 1 } : demand
  const result = buildMakeupSchedule(candidateDemand, { config: store.config, artists: [artist], works: store.publicWorks }, availabilitySnapshot.value, { windowStartTime: '06:00', bufferMinutes: 15 }, store.account?.personalProfile?.gender)
  if (result.status === 'no_solution') return []
  const assignment = result.status === 'draft' ? result.assignments[0] : undefined
  const selectedService = assignment ? artist.services.find((service) => service.id === assignment.serviceId) : undefined
  if (!selectedService || selectedService.id === candidate.serviceId) return [candidate]
  const actualCandidate = rankMakeupCandidates(candidateDemand, { config: store.config, artists: [artist], works: store.publicWorks }, store.matchFeedback, store.account?.personalProfile?.gender, { serviceId: selectedService.id })[0]
  if (!actualCandidate) return []
  return [{ ...actualCandidate, confirmations: [...actualCandidate.confirmations, '已切换为时间窗口内可安排的服务项目，内容与费用需重新确认'] }]
}))
const candidateRows = computed(() => candidates.value.flatMap((candidate) => {
  const artist = store.getPublicArtist(candidate.artistId)
  if (!artist) return []
  const service = artist.services.find((item) => item.id === candidate.serviceId)
  const work = candidate.workId ? store.getPublicWork(candidate.workId) : undefined
  return [{ candidate, artist, service, work }]
}))
const summary = computed(() => store.matchFeedbackSummary)

function emptyDemand(): MakeupDemand { return { areaId: store.activeAreaId, scene: '', style: '', people: 1, notes: '' } }
function newSessionId() { return `match-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
useAccountDraftReset(() => store.account, () =>
{
  requestRevision++
  parseRevision++
  Object.assign(demand, emptyDemand(), { date: undefined, finishTime: undefined, budgetPerPerson: undefined, needsHair: undefined, onSite: undefined })
  text.value = ''
  parsed.value = undefined
  confirmed.value = false
  showDemand.value = false
  parsing.value = false
  checkingAvailability.value = false
  availabilitySnapshot.value = undefined
  availabilityError.value = ''
  feedbackSelections.value = {}
  contactSelections.value = {}
  useAi.value = false
  legalOpen.value = false
  aiReceipt.value = undefined
  pendingParse.value = false
  pendingWithdrawal.value = ''
  withdrawing.value = false
})
onHide(() =>
{
  parseRevision++
  parsing.value = false
  useAi.value = false
  legalOpen.value = false
  aiReceipt.value = undefined
  pendingParse.value = false
})
onLoad((query) =>
{
  if (typeof query?.style === 'string' && store.config.styleTags.includes(query.style)) demand.style = query.style
  if (typeof query?.scene === 'string' && store.config.sceneTags.includes(query.scene)) demand.scene = query.scene
  if (demand.style || demand.scene) showDemand.value = true
  void loadAssistantStatus()
})
watch(demand, () =>
{
  if (confirmed.value) showDemand.value = true
  confirmed.value = false
  feedbackSelections.value = {}
  contactSelections.value = {}
  requestRevision++
  availabilitySnapshot.value = undefined
  availabilityError.value = ''
  checkingAvailability.value = false
}, { flush: 'sync' })
async function loadAssistantStatus() {
  statusLoading.value = true
  statusError.value = false
  try { status.value = await getAssistantStatus(); if (!status.value.configured) useAi.value = false }
  catch { statusError.value = true; status.value = { configured: false, mode: 'rules' }; useAi.value = false }
  finally { statusLoading.value = false }
}
function toggleAi()
{
  if (parsing.value || withdrawing.value) return
  if (useAi.value)
  {
    useAi.value = false
    return
  }
  pendingParse.value = false
  legalOpen.value = true
}
function cancelLegalConsent()
{
  legalOpen.value = false
  pendingParse.value = false
  useAi.value = false
  notice.value = '未启用远程 AI，可继续本地整理或直接填写需求卡。'
}
async function acceptAiConsent(receipt: LegalConsentReceipt)
{
  if (!legalOpen.value || receipt.scene !== 'STYLE_AI_SUMMARY' || !isRegistered()) return
  const shouldParse = pendingParse.value
  legalOpen.value = false
  pendingParse.value = false
  aiReceipt.value = receipt
  useAi.value = true
  if (shouldParse) await parse()
}
async function withdrawAiConsent()
{
  if (withdrawing.value) return
  const id = pendingWithdrawal.value || aiReceipt.value?.id
  if (!id) return
  parseRevision++
  useAi.value = false
  aiReceipt.value = undefined
  parsing.value = false
  parsed.value = undefined
  confirmed.value = false
  Object.assign(demand, emptyDemand(), { date: undefined, finishTime: undefined, budgetPerPerson: undefined, needsHair: undefined, onSite: undefined })
  text.value = ''
  pendingWithdrawal.value = id
  const isCurrent = captureAccountDraftSession(store)
  withdrawing.value = true
  try
  {
    await withdrawLegalConsent(id)
    if (!isCurrent()) return
    pendingWithdrawal.value = ''
    notice.value = '已撤回本次远程 AI 授权并清除需求文字与结果。'
  }
  catch (cause)
  {
    if (isCurrent()) notice.value = `已停止后续 AI 处理；${cause instanceof Error ? cause.message : '撤回记录暂未更新'}，请重试。`
  }
  finally
  {
    if (isCurrent()) withdrawing.value = false
  }
}
async function parse() {
  if (parsing.value || withdrawing.value) return
  if (!text.value.trim()) { uni.showToast({ title: '请先写下你的妆造需求', icon: 'none' }); return }
  if (useAi.value)
  {
    try
    {
      assertActiveLegalConsent(aiReceipt.value?.id, 'STYLE_AI_SUMMARY')
    }
    catch
    {
      useAi.value = false
      pendingParse.value = true
      legalOpen.value = true
      return
    }
  }
  const isCurrent = captureAccountDraftSession(store)
  const revision = ++parseRevision
  parsing.value = true
  showDemand.value = true
  notice.value = ''
  confirmed.value = false
  sessionId.value = newSessionId()
  feedbackSelections.value = {}
  contactSelections.value = {}
  try {
    const result = await store.parseMatchDemand(text.value.trim(), useAi.value, useAi.value ? aiReceipt.value?.id : undefined)
    if (!isCurrent() || revision !== parseRevision) return
    Object.assign(demand, emptyDemand(), { budgetPerPerson: undefined, date: undefined, finishTime: undefined, needsHair: undefined, onSite: undefined }, result.demand)
    parsed.value = result
    notice.value = result.notice || ''
  } catch (error) {
    if (!isCurrent() || revision !== parseRevision) return
    Object.assign(demand, emptyDemand(), { budgetPerPerson: undefined, date: undefined, finishTime: undefined, needsHair: undefined, onSite: undefined, notes: text.value.trim() })
    parsed.value = { demand: { ...demand }, source: 'rules', questions: [] }
    notice.value = `${error instanceof Error ? error.message : '需求暂时未能自动整理'}。可以直接填写下方需求卡。`
  } finally { if (isCurrent() && revision === parseRevision) parsing.value = false }
}
function setNumber(field: 'budgetPerPerson' | 'people', event: unknown) {
  const raw = String((event as { detail: { value: string } }).detail.value).trim()
  if (field === 'budgetPerPerson') demand.budgetPerPerson = raw ? Number(raw) : undefined
  else demand.people = raw ? Number(raw) : 0
}
function setTriState(field: 'needsHair' | 'onSite', event: unknown) { const index = Number((event as { detail: { value: string } }).detail.value); demand[field] = index === 1 ? true : index === 2 ? false : undefined }
function confirmDemand() {
  if (validationNotice.value) { uni.showToast({ title: validationNotice.value, icon: 'none' }); return }
  sessionId.value = newSessionId()
  feedbackSelections.value = {}
  contactSelections.value = {}
  confirmed.value = true
  showDemand.value = false
  void refreshAvailability()
}
async function refreshAvailability()
{
  const revision = ++requestRevision
  availabilitySnapshot.value = undefined
  availabilityError.value = ''
  if (!confirmed.value || !demand.date || !demand.finishTime || !scheduleCandidates.value.length) return
  const isCurrent = captureAccountDraftSession(store)
  checkingAvailability.value = true
  const artistIds = scheduleCandidates.value.map((candidate) => candidate.artistId)
  try
  {
    const snapshot = await store.getPublicAvailabilitySnapshot(artistIds, demand.date)
    if (isCurrent() && revision === requestRevision) availabilitySnapshot.value = snapshot
  }
  catch (cause)
  {
    if (isCurrent() && revision === requestRevision) availabilityError.value = cause instanceof Error ? cause.message : '档期暂未查证，请联系化妆师核对'
  }
  finally
  {
    if (isCurrent() && revision === requestRevision) checkingAvailability.value = false
  }
}
function feedback(artistId: string, kind: 'suitable' | 'not_suitable' | 'contact_intent', reason?: MatchFeedbackReason) {
  store.recordMatchFeedback(sessionId.value, { ...demand }, artistId, kind, reason)
  if (kind === 'contact_intent') contactSelections.value[artistId] = true
  else feedbackSelections.value[artistId] = kind
}
function unsuitable(artistId: string) {
  const reasons: Array<{ label: string; value: MatchFeedbackReason }> = [{ label: '预算不合适', value: 'budget' }, { label: '风格不合适', value: 'style' }, { label: '地区不方便', value: 'location' }, { label: '服务内容不符合', value: 'service' }, { label: '其他原因', value: 'other' }]
  uni.showActionSheet({ itemList: reasons.map((reason) => reason.label), success: ({ tapIndex }) => { const reason = reasons[tapIndex]; if (reason) feedback(artistId, 'not_suitable', reason.value) } })
}
function goDiscover() { uni.switchTab({ url: '/pages/works/index' }) }
function openArtist(artistId: string, serviceId: string, assignment?: DemandSelection)
{
  if (!confirmed.value || validationNotice.value) return
  const demandToken = saveConfirmedDemand({ ...demand }, assignment || { artistId, serviceId }, { id: store.account?.id || '', role: store.account?.role || '', generation: store.getSessionGeneration() })
  navigate('/pages/artist/index', { id: artistId, serviceId, demandToken })
}
function contact(artistId: string, serviceId: string)
{
  feedback(artistId, 'contact_intent')
  openArtist(artistId, serviceId)
}
function clearFeedback() {
  uni.showModal({ title: '清除本地匹配反馈', content: '清除当前设备保存的反馈与同类偏好，下次匹配将使用公开资料和当前需求。', confirmText: '清除', confirmColor: '#AA566F', success: ({ confirm }) => { if (confirm) { store.clearMatchFeedback(); feedbackSelections.value = {}; contactSelections.value = {}; uni.showToast({ title: '本地反馈已清除', icon: 'none' }) } } })
}
</script>

<template>
  <view class="page match-page">
    <MakeupToolHeader back title="需求匹配"/>
    <PageIntro kicker="FIND YOUR MATCH" title="找个合适的方案" icon="sparkle" />
    <GenderProfileNotice purpose="match" />
    <text class="gender-match-note">优先匹配同性化妆师，也会展示明确愿意服务所有消费者的异性化妆师。性别来自本人填写，不根据需求文字、昵称或头像推断。</text>
    <view class="demand-input surface">
      <text class="field-label">说说这次的需求</text>
      <RegisteredInputGuard kind="textarea"><textarea v-model="text" class="textarea" aria-label="妆造需求，最多500字" :disabled="!isRegistered() || (parsing)" maxlength="500" placeholder="例如：周六毕业照，3 人，每人 300 元，想要自然妆和简单发型。"/></RegisteredInputGuard>
      <text class="text-counter">{{ text.length }}/500</text>
      <button class="ai-consent" role="checkbox" :aria-checked="useAi" :disabled="isRegistered() && (parsing || withdrawing)" @tap="registeredUiAction(toggleAi, $event)"><view class="ai-consent__check" :class="{ 'ai-consent__check--selected': useAi }" aria-hidden="true"><XiamiIcon v-if="useAi" name="check" tone="white" :size="14" /></view><view><text>单独授权 AI 整理需求</text><text>可选 · 默认本地整理</text></view></button>
      <button class="assistant-info-toggle" @tap="registeredUiAction(() => { showAssistantInfo = !showAssistantInfo })">了解需求整理与隐私 <XiamiIcon name="chevron-down" :size="14"/></button><view v-if="showAssistantInfo" class="assistant-info"><text>仅在你逐项确认远程 AI 协议、运营及 AI 处理信息完成公示并成功记录本次同意后，才将需求文字与公开地区、风格和场景选项发送给服务端及已披露的 AI 处理方。不要填写身份、联系方式或健康等敏感资料。拒绝后仍可本地整理与匹配。</text><view class="assistant-status"><BrandLoading v-if="statusLoading" variant="inline" label="正在检查 AI 服务" /><text v-else>{{ status.configured ? 'AI 可用 · 由你选择是否使用' : statusError ? 'AI 状态暂不可用 · 仍可本地整理与匹配' : '当前使用本地规则 · 可直接编辑需求卡' }}</text><button v-if="!statusLoading" :disabled="isRegistered() && (parsing)" @tap="registeredUiAction(loadAssistantStatus, $event)">{{ statusError ? '重试' : '重新检查' }}</button></view></view>
      <MakeupToolButton :loading="parsing" loading-label="正在整理妆造需求" @tap="registeredUiAction(parse, $event)">整理需求</MakeupToolButton>
      <text v-if="parsed" class="source-note">{{ parsed.source === 'ai' ? 'AI生成需求摘要 · DeepSeek，请核对结果。' : '本次文字使用本地规则整理；请核对或补充结果。' }}</text>
      <text v-if="notice" class="parse-notice">{{ notice }}</text>
      <MakeupToolButton v-if="aiReceipt || pendingWithdrawal" variant="text" :loading="withdrawing" loading-label="正在记录撤回" @tap="registeredUiAction(withdrawAiConsent, $event)">{{ pendingWithdrawal ? '重试记录撤回' : '撤回 AI 授权并清除本次需求' }}</MakeupToolButton>
      <view v-if="parsed?.questions.length" class="parse-questions"><text>整理时发现以下内容需要核对：</text><text v-for="question in parsed.questions" :key="question">· {{ question }}</text></view>
    </view>

    <button v-if="!showDemand && !confirmed" class="manual-entry" @tap="registeredUiAction(() => { showDemand = true })">直接填写需求卡 <XiamiIcon name="arrow-right" :size="16"/></button><view v-if="confirmed && !showDemand" class="demand-summary surface"><view><text>{{ store.areaName(demand.areaId) }} · {{ demand.scene }}</text><text>{{ demand.style || '不限风格' }} · {{ demand.people }} 人 · {{ demand.budgetPerPerson === undefined ? '预算未定' : `每人服务基价 ¥${demand.budgetPerPerson}` }}</text></view><button @tap="registeredUiAction(() => { showDemand = true })">修改需求 <XiamiIcon name="edit" :size="16"/></button></view><view v-if="showDemand" class="demand-card">
      <view class="card-heading"><text>核对需求卡</text><text>地区和场景必选；其余可按实际补充</text></view>
      <view class="field-pair"><view><text class="field-label">服务地区 *</text><CampusAreaPicker :areas="store.config.areas" :model-value="demand.areaId" :disabled="parsing" @select="registeredUiAction((id) => { demand.areaId = id }, $event)" /></view><view><text class="field-label">服务场景 *</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" :range="scenes" :value="Math.max(0, scenes.indexOf(demand.scene))" @change="registeredUiAction(() => { demand.scene = Number($event.detail.value) === 0 ? '' : scenes[Number($event.detail.value)] || '' })"><view class="input picker-value">{{ demand.scene || '请选择场景' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view>
      <text class="field-label">妆容风格</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" :range="styles" :value="Math.max(0, styles.indexOf(demand.style))" @change="registeredUiAction(() => { demand.style = Number($event.detail.value) === 0 ? '' : styles[Number($event.detail.value)] || '' })"><view class="input picker-value">{{ demand.style || '不限风格' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard>
      <view class="field-pair"><view><text class="field-label">每人服务基价预算（元）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered() || (parsing)" :value="demand.budgetPerPerson ?? ''" aria-label="每人预算，元" class="input" type="digit" placeholder="预算未定" @input="registeredUiAction(() => { setNumber('budgetPerPerson', $event) })"/></RegisteredInputGuard></view><view><text class="field-label">服务人数 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered() || (parsing)" :value="demand.people || ''" aria-label="服务人数" class="input" type="number" placeholder="请填写人数" @input="registeredUiAction(() => { setNumber('people', $event) })"/></RegisteredInputGuard></view></view>
      <text class="default-note">人数默认 1 人，请按实际核对。预算为服务基价，不含消费者 5% 服务费；化妆师侧另按基价计提 5%。</text>
      <button class="details-toggle" @tap="registeredUiAction(() => { showDetails = !showDetails })"><text>日期、发型与上门</text><XiamiIcon :name="showDetails ? 'close' : 'chevron-down'" :size="16"/></button><text v-if="!showDetails" class="detail-summary">{{ [demand.date, demand.finishTime ? `完成时间 ${demand.finishTime}` : '', demand.needsHair === true ? '需要发型' : demand.needsHair === false ? '只需妆面' : '', demand.onSite === true ? '需要上门' : demand.onSite === false ? '无需上门' : '', demand.notes ? '含补充需求' : ''].filter(Boolean).join(' · ') || '可按实际需要补充' }}</text><view v-if="showDetails" class="demand-details"><view class="field-pair"><view><view class="optional-heading"><text class="field-label">日期（可选）</text><button v-if="demand.date" aria-label="清除日期" @tap="registeredUiAction(() => { demand.date = undefined })">清除</button></view><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" mode="date" :value="demand.date || ''" @change="registeredUiAction(() => { demand.date = $event.detail.value })"><view class="input picker-value">{{ demand.date || '日期未定' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view><view><view class="optional-heading"><text class="field-label">最晚完成时间（可选）</text><button v-if="demand.finishTime" aria-label="清除完成时间" @tap="registeredUiAction(() => { demand.finishTime = undefined })">清除</button></view><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" mode="time" :value="demand.finishTime || ''" @change="registeredUiAction(() => { demand.finishTime = $event.detail.value })"><view class="input picker-value">{{ demand.finishTime || '时间未定' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view>
      <view class="field-pair"><view><text class="field-label">发型需求</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" :range="hairOptions" :value="demand.needsHair === true ? 1 : demand.needsHair === false ? 2 : 0" @change="registeredUiAction(() => { setTriState('needsHair', $event) })"><view class="input picker-value">{{ hairOptions[demand.needsHair === true ? 1 : demand.needsHair === false ? 2 : 0] }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view><view><text class="field-label">上门需求</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (parsing)" :range="onSiteOptions" :value="demand.onSite === true ? 1 : demand.onSite === false ? 2 : 0" @change="registeredUiAction(() => { setTriState('onSite', $event) })"><view class="input picker-value">{{ onSiteOptions[demand.onSite === true ? 1 : demand.onSite === false ? 2 : 0] }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard></view></view>
      <text class="field-label">补充需求（可选）</text><RegisteredInputGuard kind="textarea"><textarea v-model="demand.notes" :disabled="!isRegistered() || (parsing)" aria-label="补充需求" class="textarea demand-notes" maxlength="500" placeholder="例如：集合地点、妆容偏好和特殊服务要求"/></RegisteredInputGuard></view>
      <text v-if="validationNotice" class="validation-note">{{ validationNotice }}</text>
      <MakeupToolButton class="confirm-button" :disabled="isRegistered() && (Boolean(validationNotice) || parsing)" @tap="registeredUiAction(confirmDemand, $event)">{{ confirmed ? '重新确认本次需求' : '确认需求，查看方案' }}</MakeupToolButton>
    </view>

    <view v-if="confirmed" class="matches">
      <view class="section-heading"><text class="section-heading__title">匹配方案</text><text class="muted">{{ candidateRows.length }} 个</text></view>
      <text class="matches-note">结合公开服务资料与已确认需求整理。公开档期只反映已登记日程，未锁定时段，仍需化妆师确认接单。</text>
      <view class="schedule-draft" role="status"><view class="card-heading"><text>{{ demand.people > 1 ? '多人协作草案' : '时间安排草案' }}</text><text v-if="runtimeConfig.isDemo">本机模拟日程</text></view><BrandLoading v-if="checkingAvailability" variant="inline" label="正在核对已登记日程" /><text v-else-if="availabilityError" class="validation-note">{{ availabilityError }}</text><text v-else>{{ schedule?.message }}</text><view v-if="schedule?.status === 'draft'" class="draft-assignments"><view v-for="(assignment, index) in schedule.assignments" :key="`${assignment.artistId}-${assignment.startAt}`"><text>{{ index + 1 }}. {{ store.getPublicArtist(assignment.artistId)?.displayName }} · {{ assignment.people }} 人</text><text>{{ bookingTime(assignment.startAt, assignment.endAt) }}</text><button @tap="registeredUiAction(() => { openArtist(assignment.artistId, assignment.serviceId, assignment) })">携带此安排去确认 <XiamiIcon name="arrow-right" :size="16" /></button></view></view><text v-for="item in schedule?.assumptions || []" :key="item" class="draft-note">{{ item }}</text><text v-if="schedule?.unassignedPeople" class="draft-note">还有 {{ schedule.unassignedPeople }} 人需要另行安排。</text><button v-if="demand.date && demand.finishTime && !checkingAvailability" class="draft-refresh" @tap="registeredUiAction(refreshAvailability, $event)">重新核对档期</button><button v-if="!demand.date || !demand.finishTime" class="draft-refresh" @tap="registeredUiAction(() => { showDemand = true; showDetails = true })">补充日期与最晚完成时间</button></view>
      <BrandLoading v-if="store.loading" label="正在准备公开资料" />
      <EmptyState v-else-if="store.loadError" title="公开资料暂未加载" :description="store.loadError" action="重新加载" @action="registeredUiAction(store.loadPublicCatalog, $event)"/>
      <EmptyState v-else-if="validationNotice" title="需求尚未确认完整" :description="validationNotice"/>
      <EmptyState v-else-if="!candidateRows.length" title="暂时没有合适方案" description="可修改预算、服务地区或最晚完成时间后重新匹配，也可查看作品并联系化妆师商量。" action="修改需求" @action="registeredUiAction(() => { showDemand = true })"/>
      <view v-else class="candidate-list"><MatchCandidateCard v-for="row in candidateRows" :key="`${row.artist.id}-${row.candidate.serviceId}-${row.work?.id || 'no-work'}`" :candidate="row.candidate" :artist="row.artist" :service="row.service" :work="row.work" :area-name="store.areaName(demand.areaId)" :suitability="feedbackSelections[row.artist.id]" :contact-intent="contactSelections[row.artist.id]" @suitable="registeredUiAction(() => { feedback(row.artist.id, 'suitable') })" @unsuitable="registeredUiAction(() => { unsuitable(row.artist.id) })" @contact="registeredUiAction(() => { contact(row.artist.id, row.candidate.serviceId) })" @artist="registeredUiAction(() => { openArtist(row.artist.id, row.candidate.serviceId) })" @work="registeredUiAction(() => { row.work && navigate('/pages/works/detail', { id: row.work.id }) })"/></view>
    </view>

    <button class="feedback-toggle" @tap="registeredUiAction(() => { showFeedback = !showFeedback })"><text>本机匹配反馈</text><XiamiIcon :name="showFeedback ? 'close' : 'chevron-down'" :size="16"/></button><view v-if="showFeedback" class="feedback-summary surface"><view class="card-heading"><text>本机匹配反馈</text><text>仅为本地使用记录；不代表全站经营数据</text></view><view class="feedback-summary__numbers"><view><text>{{ summary.sessions }}</text><text>反馈会话</text></view><view><text>{{ summary.suitable }}</text><text>合适</text></view><view><text>{{ summary.unsuitable }}</text><text>不合适</text></view><view><text>{{ summary.contactIntent }}</text><text>联系意向</text></view></view><button @tap="registeredUiAction(clearFeedback, $event)">清除本地匹配反馈</button></view>
    <LegalConsentDialog v-if="legalOpen" scene="STYLE_AI_SUMMARY" cancel-label="不用 AI，继续本地整理" @accept="registeredUiAction(acceptAiConsent, $event)" @cancel="cancelLegalConsent" />
  </view>
</template>

<style scoped lang="scss">
.ai-consent__check { width: 20px; height: 20px; flex: none; display: flex; align-items: center; justify-content: center; border: 1px solid var(--makeup-secondary); border-radius: 4px; }
.ai-consent__check--selected { border-color: var(--makeup-primary); background: var(--makeup-primary); }
.schedule-draft { margin: 20rpx 0; padding: 24rpx 0; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); color: var(--makeup-secondary); font-size: 14px; line-height: 1.65; }
.draft-assignments > view { margin-top: 16rpx; padding: 18rpx; background: var(--makeup-soft); }
.draft-assignments text { display: block; }
.draft-assignments text:first-child { color: var(--makeup-text); font-weight: 700; }
.draft-assignments button, .draft-refresh { min-height: 44px; margin: 8rpx 0 0; padding: 8rpx 0; display: flex; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-primary); font-size: 14px; text-align: left; }
.draft-note { display: block; margin-top: 8rpx; font-size: 12px; }

.gender-match-note { display: block; margin: 22rpx 0; color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.match-page { padding-bottom: calc(64rpx + var(--makeup-safe-bottom)); }
.intro { margin: 16rpx 0 24rpx; display: flex; flex-direction: column; gap: 8rpx; color: var(--makeup-secondary); font-size: 13px; }
.intro__title { color: var(--makeup-text); font-size: 18px; font-weight: 750; }
.demand-input, .demand-card, .feedback-summary { margin-bottom: 24rpx; padding: 24rpx; }
.demand-input > .field-label { margin-top: 0; }
.demand-input .textarea { min-height: 200rpx; padding: 20rpx; font-size: 13px; }
.text-counter { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 12px; text-align: right; }
.ai-consent { margin: 16rpx 0 12rpx; display: flex; align-items: flex-start; gap: 12rpx; }
.ai-consent checkbox { flex: none; }
.ai-consent > view { display: flex; flex-direction: column; gap: 6rpx; font-size: 13px; }
.ai-consent > view text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.ai-consent--disabled > view text:first-child { color: var(--makeup-secondary); }
.assistant-status { min-height: 52rpx; margin-bottom: 18rpx; display: flex; align-items: center; gap: 12rpx; color: var(--makeup-sage-deep); font-size: 12px; }
.assistant-status > text { flex: 1; }
.assistant-status button { min-height: 72rpx; margin: 0; padding: 12rpx; background: transparent; color: var(--makeup-sage-deep); font-size: 12px; }
.source-note, .parse-notice { display: block; margin-top: 14rpx; font-size: 12px; }
.source-note { color: var(--makeup-secondary); }
.parse-notice { padding: 16rpx; border-radius: 16rpx; background: var(--makeup-sky-soft); color: var(--makeup-text); }
.parse-questions { margin-top: 14rpx; display: flex; flex-direction: column; gap: 6rpx; color: var(--makeup-secondary); font-size: 12px; }
.card-heading { display: flex; flex-direction: column; gap: 6rpx; }
.card-heading > text:first-child { font-size: 15px; font-weight: 750; }
.card-heading > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.field-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; }
.field-pair > view { min-width: 0; }
.demand-card .field-label { margin: 24rpx 0 10rpx; font-size: 12px; }
.demand-card .input { min-height: 88rpx; padding: 20rpx 16rpx; border-radius: 20rpx; font-size: 13px; }
.picker-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.default-note { display: block; margin-top: 12rpx; color: var(--makeup-secondary); font-size: 12px; }
.optional-heading { display: flex; align-items: baseline; justify-content: space-between; }
.optional-heading button { min-height: 72rpx; margin: 0; padding: 10rpx 0 10rpx 8rpx; background: transparent; color: var(--makeup-sage-deep); font-size: 12px; }
.demand-notes { min-height: 144rpx; padding: 20rpx; font-size: 13px; }
.validation-note { display: block; margin: 14rpx 0 0; color: var(--makeup-error); font-size: 12px; }
.confirm-button { margin-top: 22rpx; }
.matches .section-heading { margin: 32rpx 0 12rpx; }
.matches .section-heading__title { font-size: 16px; }
.matches-note { display: block; margin-bottom: 20rpx; color: var(--makeup-secondary); font-size: 12px; }
.candidate-list { display: flex; flex-direction: column; gap: 22rpx; }
.feedback-summary { margin-top: 28rpx; }
.feedback-summary__numbers { margin-top: 20rpx; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12rpx; }
.feedback-summary__numbers > view { display: flex; flex-direction: column; gap: 4rpx; align-items: center; }
.feedback-summary__numbers > view text:first-child { font-size: 16px; font-weight: 700; }
.feedback-summary__numbers > view text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.feedback-summary > button { width: 100%; min-height: 88rpx; margin: 20rpx 0 0; padding: 12rpx; border-top: 2rpx solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-secondary); font-size: 12px; }

.intro { margin: 26rpx 0; font-size: 15px; line-height: 1.6; }
.intro__eyebrow { font-size: 12px; letter-spacing: 3rpx; color: var(--makeup-primary); }
.intro__title { font-size: 21px; }
.demand-input { padding: 24rpx; border-radius: 12rpx; }
.demand-input .textarea { min-height: 236rpx; font-size: 15px; line-height: 1.6; }
.ai-consent { width: 100%; min-height: 48px; margin: 20rpx 0 0; padding: 12px 0; background: transparent; color: var(--makeup-text); text-align: left; line-height: 1.5; }
.ai-consent > view { font-size: 15px; }
.ai-consent > view text:last-child { font-size: 13px; }
.assistant-info-toggle { min-height: 88rpx; margin: 0 0 14rpx; padding: 0; display: flex; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-secondary); text-align: left; font-size: 13px; }
.assistant-info { padding: 0 0 18rpx; color: var(--makeup-secondary); font-size: 13px; }
.assistant-status { font-size: 13px; margin: 16rpx 0 0; }
.manual-entry { width: 100%; min-height: 96rpx; padding: 0; margin: 0; display: flex; align-items: center; justify-content: center; gap: 12rpx; background: transparent; color: var(--makeup-primary); font-size: 15px; }
.demand-card { margin: 24rpx 0; padding: 0; }
.card-heading > text:first-child { font-size: 17px; }
.card-heading > text:last-child { font-size: 13px; }
.demand-card .field-label { font-size: 15px; }
.demand-card .input { border-radius: 12rpx; font-size: 15px; }
.demand-summary { display: flex; align-items: center; gap: 12rpx; padding: 24rpx; }
.demand-summary > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.demand-summary > view > text:first-child { font-size: 15px; font-weight: 700; }
.demand-summary > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.demand-summary > button { min-height: 88rpx; margin: 0; padding: 10rpx 0 10rpx 12rpx; display: flex; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-primary); font-size: 13px; }
.details-toggle, .feedback-toggle { width: 100%; min-height: 96rpx; margin: 20rpx 0 0; padding: 14rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 10rpx; border-top: 1rpx solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-text); text-align: left; font-size: 15px; }
.detail-summary { display: block; color: var(--makeup-secondary); font-size: 13px; }
.demand-notes, .matches-note, .parse-notice, .source-note, .parse-questions, .default-note, .validation-note { font-size: 15px; }
.feedback-summary { margin: 0; padding: 24rpx; }
.feedback-summary__numbers > view text:last-child { font-size: 13px; }

.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 6px; white-space: normal; }
.picker-value :deep(.xiami-icon) { flex: none; }
</style>

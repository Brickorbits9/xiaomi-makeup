<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'
import { useAccountDraftReset } from '@/utils/accountDraft'

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onHide, onLoad, onUnload } from '@dcloudio/uni-app'
import type { AssistantStatus, FaceFeatureSummary, LegalConsentReceipt, LegalScene, MakeupStyleRecommendation, StylePlanResult, StyleSkinSelfReport } from '@makeup-tool/contracts'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import PageIntro from '@/components/PageIntro.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import LegalConsentDialog from '@/components/LegalConsentDialog.vue'
import { assertActiveLegalConsent, generateStylePlan, getAssistantStatus, withdrawLegalConsent } from '@/services/api'
import { createWechatFaceCapture, getWechatFaceSupport } from '@/services/face-vision'
import type { FaceAnalysisResult } from '@/services/face-analysis'
// #ifdef H5
import { analyzeH5Face, disposeH5Face } from '@/services/face-vision-h5'
// #endif
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate, switchTab } from '@/utils/navigation'

const store = useMakeupToolStore()
const step = ref(1)
const useAi = ref(false)
const legalScene = ref<LegalScene>()
const faceReceipt = ref<LegalConsentReceipt>()
const aiReceipt = ref<LegalConsentReceipt>()
const pendingWithdrawals = ref<string[]>([])
const withdrawing = ref(false)
const showPrivacy = ref(false)
const showCorrections = ref(false)
const busy = ref(false)
const planning = ref(false)
const cameraOpen = ref(false)
const preview = ref('')
const message = ref('')
const warnings = ref<string[]>([])
const features = ref<FaceFeatureSummary>()
const preference = ref('')
const scene = ref('')
const skin = ref<StyleSkinSelfReport>('unsure')
const result = ref<StylePlanResult>()
const expanded = ref<string[]>([])
const status = ref<AssistantStatus>({ configured: false, mode: 'rules' })
const statusLoading = ref(false)
const statusMessage = ref('')
const supportMessage = ref('')
const h5Host = ref<HTMLElement | { $el?: HTMLElement }>()
const pageRoot = ref<HTMLElement | { $el?: HTMLElement }>()
let capture: ReturnType<typeof createWechatFaceCapture> | undefined
let generation = 0
// #ifdef H5
let media: MediaStream | undefined
let video: HTMLVideoElement | undefined
// #endif

const fields = [
  { key: 'faceShape', label: '轮廓', values: ['unknown', 'oval', 'round', 'long', 'square', 'heart'], labels: ['暂不确定', '椭圆轮廓', '偏圆轮廓', '偏长轮廓', '利落下颌', '上宽下窄'] },
  { key: 'eyeSpacing', label: '眼距', values: ['unknown', 'close', 'balanced', 'wide'], labels: ['暂不确定', '较集中', '适中', '较舒展'] },
  { key: 'eyeAspect', label: '眼形', values: ['unknown', 'narrow', 'balanced', 'round'], labels: ['暂不确定', '偏细长', '适中', '偏圆润'] },
  { key: 'noseWidth', label: '鼻翼', values: ['unknown', 'narrow', 'balanced', 'wide'], labels: ['暂不确定', '相对窄', '适中', '相对宽'] },
  { key: 'lipFullness', label: '唇形', values: ['unknown', 'thin', 'balanced', 'full'], labels: ['暂不确定', '线条较轻', '适中', '较饱满'] },
] as const
const skinOptions: StyleSkinSelfReport[] = ['unsure', 'dry', 'oily', 'combination', 'balanced', 'sensitive']
const skinLabels = ['不确定', '偏干', '易出油', '混合', '较均衡', '容易敏感']
const quickWords = ['清透自然', '温柔玫瑰', '利落线条', '复古红唇']
const intro = computed(() => step.value === 1 ? { kicker: 'YOUR MAKEUP GUIDE', title: '自拍找妆造' } : step.value === 2 ? { kicker: 'MAKE IT YOURS', title: '说说你喜欢的' } : { kicker: 'YOUR STYLE EDIT', title: '适合你的灵感' })
const featureLabel = (key: typeof fields[number]['key']) => {
  const field = fields.find((item) => item.key === key)!
  return field.labels[Math.max(0, (field.values as readonly string[]).indexOf(features.value?.[key] || 'unknown'))]
}
const sourceLabel = computed(() => features.value?.source === 'manual' ? '自主填写 · 未做自动识别' : '本机分析 · 形态参考')
const summaryRows = computed(() => [
  { icon: 'user', title: featureLabel('faceShape'), detail: '可见轮廓' },
  { icon: 'sparkle', title: featureLabel('eyeAspect'), detail: `眼形 · 眼距${featureLabel('eyeSpacing')}` },
  { icon: 'brush', title: featureLabel('lipFullness'), detail: `唇形 · 鼻翼${featureLabel('noseWidth')}` },
])
useAccountDraftReset(() => store.account, () =>
{
  clearSession()
  pendingWithdrawals.value = []
  withdrawing.value = false
})

onLoad(() => {
  // #ifdef MP-WEIXIN
  const support = getWechatFaceSupport()
  supportMessage.value = support.supported ? '' : support.message
  // #endif
  // #ifdef H5
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) supportMessage.value = '当前浏览器无法自拍，可换用微信真机或自主填写。'
  // #endif
  void loadStatus()
})
async function loadStatus() {
  statusLoading.value = true
  statusMessage.value = ''
  try { status.value = await getAssistantStatus(); if (!status.value.configured) { useAi.value = false; statusMessage.value = 'AI 未连接，可先用本地建议' } }
  catch { status.value = { configured: false, mode: 'rules' }; useAi.value = false; statusMessage.value = 'AI 暂不可用，可先用本地建议' }
  finally { statusLoading.value = false }
}
function stopCamera() {
  // #ifdef H5
  media?.getTracks().forEach((track) => track.stop())
  media = undefined
  if (video) { video.pause(); video.srcObject = null; video.remove(); video = undefined }
  // #endif
  cameraOpen.value = false
}
function releaseCapture() {
  capture?.dispose(); capture = undefined
  stopCamera()
  // #ifdef H5
  disposeH5Face()
  // #endif
  preview.value = ''
}
function clearSession() {
  generation++
  releaseCapture()
  busy.value = false; planning.value = false; step.value = 1
  features.value = undefined; result.value = undefined; warnings.value = []; message.value = ''
  preference.value = ''; scene.value = ''; skin.value = 'unsure'; expanded.value = []
  faceReceipt.value = undefined; aiReceipt.value = undefined; legalScene.value = undefined
  useAi.value = false; showCorrections.value = false; showPrivacy.value = false
}
onHide(() => {
  // chooseMedia presents WeChat's native camera while capture() is pending; no detector is running then.
  // Other navigation/background transitions clear this page's temporary personal data.
  // #ifdef MP-WEIXIN
  if (capture?.isCameraPending()) return
  // #endif
  clearSession()
})
onUnload(clearSession)
function activateButton(event: KeyboardEvent) {
  // #ifdef H5
  if (event.defaultPrevented || event.repeat || !['Enter', ' '].includes(event.key) || !(event.target instanceof HTMLElement)) return
  const button = event.target.closest<HTMLElement>('uni-button[tabindex="0"]')
  const root = pageRoot.value instanceof HTMLElement ? pageRoot.value : pageRoot.value?.$el
  if (!button || !root?.contains(button) || button.hasAttribute('disabled') || !button.getClientRects().length) return
  event.preventDefault(); event.stopPropagation(); button.click()
  // #endif
}
function visibilityChanged() {
  // #ifdef H5
  if (document.hidden) clearSession()
  // #endif
}
onMounted(() => {
  // #ifdef H5
  document.addEventListener('keydown', activateButton)
  document.addEventListener('visibilitychange', visibilityChanged)
  // #endif
})
onBeforeUnmount(() => {
  clearSession()
  // #ifdef H5
  document.removeEventListener('keydown', activateButton)
  document.removeEventListener('visibilitychange', visibilityChanged)
  // #endif
})
function acceptAnalysis(analysis: FaceAnalysisResult) {
  // General limitations are already beside the features and in the privacy panel.
  warnings.value = analysis.quality.warnings.filter((warning) => !/未测量发际线|肤质与真实肤色/.test(warning))
  if (!analysis.quality.ok) { message.value = analysis.quality.message; releaseCapture(); return }
  features.value = { ...analysis.summary }
  step.value = 2; message.value = ''; showCorrections.value = false
}
async function startSelfie() {
  if (busy.value || withdrawing.value) return
  try
  {
    assertActiveLegalConsent(faceReceipt.value?.id || '', 'FACE_LOCAL_ANALYSIS')
  }
  catch
  {
    legalScene.value = 'FACE_LOCAL_ANALYSIS'
    return
  }
  message.value = ''; warnings.value = []; releaseCapture()
  const current = ++generation
  busy.value = true
  try {
    // #ifdef MP-WEIXIN
    const support = getWechatFaceSupport()
    if (!support.supported) throw new Error(support.message)
    capture = createWechatFaceCapture()
    const shot = await capture.capture()
    if (current !== generation) return
    preview.value = shot.imagePath
    acceptAnalysis(shot.analysis)
    // #endif
    // #ifdef H5
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('请在 HTTPS 或本机浏览器中使用自拍。')
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false })
    if (current !== generation) { stream.getTracks().forEach((track) => track.stop()); return }
    media = stream
    cameraOpen.value = true
    await nextTick()
    if (current !== generation) { stream.getTracks().forEach((track) => track.stop()); return }
    const host = h5Host.value instanceof HTMLElement ? h5Host.value : h5Host.value?.$el
    if (!host) throw new Error('相机画面未准备好，请重试。')
    video = document.createElement('video')
    video.autoplay = true; video.muted = true; video.playsInline = true
    video.setAttribute('aria-label', '前置摄像头实时画面')
    video.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;transform:scaleX(-1)'
    host.appendChild(video); video.srcObject = stream
    await video.play()
    // #endif
  } catch (error) {
    if (current !== generation) return
    stopCamera()
    const detail = error instanceof Error ? error.message : String((error as { errMsg?: string })?.errMsg || '')
    message.value = /cancel|取消/i.test(detail) ? '已取消自拍，随时可以再试。' : /denied|NotAllowed|auth deny|权限/i.test(detail) ? '相机未获授权。可在微信或浏览器设置中开启，也可自主填写。' : detail || '自拍未完成，请重试。'
  } finally { if (current === generation) busy.value = false }
}
async function takeH5Photo() {
  // #ifdef H5
  if (!video?.videoWidth || busy.value) { message.value = '相机画面正在准备，请稍后拍照。'; return }
  const current = ++generation
  busy.value = true; message.value = ''
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
  canvas.width = Math.round(video.videoWidth * ratio); canvas.height = Math.round(video.videoHeight * ratio)
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('当前浏览器无法读取自拍，请换用微信。')
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    preview.value = canvas.toDataURL('image/jpeg', .85)
    stopCamera()
    const analysisTask = analyzeH5Face(canvas)
    canvas.width = 0; canvas.height = 0
    const analysis = await analysisTask
    if (current === generation) acceptAnalysis(analysis)
  } catch (error) { if (current === generation) { message.value = error instanceof Error ? error.message : '分析未完成，请重新自拍。'; releaseCapture() } }
  finally { canvas.width = 0; canvas.height = 0; if (current === generation) busy.value = false }
  // #endif
}
function cancelCamera() { generation++; releaseCapture(); busy.value = false; message.value = '已关闭相机。' }
function manualEntry() {
  generation++; releaseCapture(); busy.value = false; message.value = ''; warnings.value = []
  faceReceipt.value = undefined; legalScene.value = undefined
  features.value = { version: 1, source: 'manual', confidence: 'low', faceShape: 'unknown', eyeSpacing: 'unknown', eyeAspect: 'unknown', noseWidth: 'unknown', lipFullness: 'unknown' }
  showCorrections.value = true; step.value = 2
}
function updateFeature(key: typeof fields[number]['key'], event: { detail: { value: string | number } }) {
  if (!features.value || planning.value) return
  const field = fields.find((item) => item.key === key)!
  const value = field.values[Number(event.detail.value)]
  if (!value) return
  features.value = { ...features.value, [key]: value, source: 'manual', confidence: 'low' }
  result.value = undefined
}
function addWord(word: string) { if (!planning.value && !preference.value.includes(word)) preference.value = [preference.value.trim(), word].filter(Boolean).join('，').slice(0, 500) }
async function makePlan() {
  if (planning.value || !features.value) return
  if (!preference.value.trim()) { message.value = '写下一个关键词，或点选喜欢的风格。'; return }
  if (useAi.value)
  {
    try
    {
      assertActiveLegalConsent(aiReceipt.value?.id || '', 'STYLE_AI_SUMMARY')
    }
    catch
    {
      useAi.value = false
      legalScene.value = 'STYLE_AI_SUMMARY'
      message.value = '请先单独确认远程 AI 处理，或使用本地建议。'
      return
    }
  }
  message.value = ''; planning.value = true
  const current = ++generation
  try {
    const plan = await generateStylePlan({ features: { ...features.value }, preference: preference.value.trim(), scene: scene.value, skinSelfReport: skin.value, useAi: useAi.value, ...(useAi.value ? { consentVersion: 'style-summary-v1' as const, consentReceiptId: aiReceipt.value!.id } : {}) })
    if (current === generation) { result.value = plan; step.value = 3; expanded.value = []; uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }
  } catch (error) { if (current === generation) message.value = error instanceof Error ? error.message : '暂时无法生成，请检查偏好后再试。' }
  finally { if (current === generation) planning.value = false }
}
function referenceWork(item: MakeupStyleRecommendation) { return store.publicWorks.find((work) => work.style === item.catalogStyle) }
function discover(item: MakeupStyleRecommendation, viewMode: 'works' | 'artists') {
  const style = store.config.styleTags.includes(item.catalogStyle) ? item.catalogStyle : ''
  store.setDiscoveryPreset({ areaId: store.activeAreaId, query: '', style, scene: '', priceMin: undefined, priceMax: undefined, viewMode })
  clearSession(); switchTab('/pages/works/index')
}
function openReference(id: string) { clearSession(); navigate('/pages/works/detail', { id }) }
function openDemand(style: string)
{
  const selectedStyle = store.config.styleTags.includes(style) ? style : ''
  const selectedScene = store.config.sceneTags.includes(scene.value) ? scene.value : ''
  clearSession()
  navigate('/pages/match/index', { style: selectedStyle, scene: selectedScene })
}
function editPreference() { step.value = 2; result.value = undefined; message.value = ''; uni.pageScrollTo({ scrollTop: 0, duration: 0 }) }
function toggleDetails(id: string) { expanded.value = expanded.value.includes(id) ? expanded.value.filter((value) => value !== id) : [...expanded.value, id] }
function requestSelfie()
{
  if (!busy.value && !withdrawing.value) legalScene.value = 'FACE_LOCAL_ANALYSIS'
}
function toggleAi()
{
  if (planning.value || withdrawing.value) return
  if (useAi.value)
  {
    useAi.value = false
    return
  }
  legalScene.value = 'STYLE_AI_SUMMARY'
}
function cancelLegalConsent()
{
  const scene = legalScene.value
  legalScene.value = undefined
  if (scene === 'FACE_LOCAL_ANALYSIS') manualEntry()
  else if (scene === 'STYLE_AI_SUMMARY') useAi.value = false
}
async function acceptLegalConsent(receipt: LegalConsentReceipt)
{
  if (!isRegistered() || receipt.scene !== legalScene.value) return
  legalScene.value = undefined
  if (receipt.scene === 'FACE_LOCAL_ANALYSIS')
  {
    faceReceipt.value = receipt
    await startSelfie()
  }
  else if (receipt.scene === 'STYLE_AI_SUMMARY')
  {
    aiReceipt.value = receipt
    useAi.value = true
    message.value = receipt.recordMode === 'device-demo' ? '已记录本机演示同意；演示不会发送远程 AI 请求。' : '已记录本次远程 AI 处理同意。'
  }
}
async function withdrawStyleConsent()
{
  if (withdrawing.value) return
  const ids = [...new Set([...pendingWithdrawals.value, ...[faceReceipt.value?.id, aiReceipt.value?.id].filter((id): id is string => Boolean(id))])]
  clearSession()
  pendingWithdrawals.value = ids
  if (!ids.length) return
  const accountId = store.account?.id
  withdrawing.value = true
  const failed: string[] = []
  for (const id of ids)
  {
    if (accountId !== store.account?.id) return
    try { await withdrawLegalConsent(id) }
    catch { failed.push(id) }
  }
  if (accountId !== store.account?.id) return
  pendingWithdrawals.value = failed
  withdrawing.value = false
  message.value = failed.length ? '已停止本次分析并清除页面数据；撤回记录暂未更新，请重试。' : '已撤回本次授权并清除自拍与建议，可继续自主填写。'
}
</script>

<template>
  <view ref="pageRoot" class="page style-page">
    <MakeupToolHeader back title="妆造助手" />
    <PageIntro :kicker="intro.kicker" :title="intro.title" icon="sparkle" />
    <view class="style-steps" aria-label="自拍、偏好、方案三个步骤">
      <view v-for="(label, index) in ['自拍', '偏好', '方案']" :key="label" :class="['style-step', { 'style-step--active': step === index + 1, 'style-step--done': step > index + 1 }]" :aria-current="step === index + 1 ? 'step' : undefined"><text>{{ `0${index + 1}` }}</text><text>{{ label }}</text></view>
    </view>

    <template v-if="step === 1">
      <view v-if="!cameraOpen" class="selfie-guide">
        <image src="/static/style/face-guide.png" mode="aspectFit" class="selfie-guide__image" aria-label="正面自拍和五官关键点示意图" />
        <text class="selfie-guide__title">从你的特点，找到喜欢的风格</text>
        <view class="photo-hints"><text>自然光</text><text>正面单人</text><text>关闭美颜</text></view>
      </view>
      <!-- #ifdef H5 -->
      <view v-if="cameraOpen" class="camera-preview"><view ref="h5Host" class="camera-preview__video" /><text class="camera-preview__hint">正面看向镜头，让整张脸进入画面</text></view>
      <view v-if="cameraOpen" class="camera-actions"><MakeupToolButton :loading="busy" loading-label="正在进行本机自拍分析" @tap="registeredUiAction(takeH5Photo, $event)">拍照并分析</MakeupToolButton><MakeupToolButton variant="text" @tap="cancelCamera">关闭相机</MakeupToolButton></view>
      <!-- #endif -->
      <view v-if="!cameraOpen" class="selfie-start">
        <text class="small-note">仅向已满 18 周岁的用户开放。开启前请单独阅读并确认本机面部分析协议。</text>
        <MakeupToolButton :loading="busy" loading-label="正在进行本机自拍分析" :disabled="withdrawing" @tap="registeredUiAction(requestSelfie, $event)"><XiamiIcon name="user" tone="white" :size="20" />阅读协议并开启自拍</MakeupToolButton>
        <view class="privacy-caption"><XiamiIcon name="shield" tone="muted" :size="15" /><text>自拍不上传 · 离开清除 · 不做身份识别</text></view>
        <text v-if="supportMessage" class="small-note">{{ supportMessage }}</text>
        <MakeupToolButton variant="text" :disabled="isRegistered() && (busy)" @tap="registeredUiAction(manualEntry, $event)">不用自拍，自主填写</MakeupToolButton>
      </view>
    </template>

    <template v-if="step === 2 && features">
      <view class="face-summary surface">
        <view class="face-summary__top"><image :src="preview || '/static/style/face-guide.png'" class="face-summary__photo" mode="aspectFill" aria-label="本次自拍；仅在当前页面临时展示" /><view><text class="small-kicker">FACE NOTES</text><text class="face-summary__label">{{ sourceLabel }}</text><button class="text-action" @tap="clearSession"><XiamiIcon name="edit" :size="16" />重新自拍</button></view></view>
        <view class="feature-grid"><view v-for="row in summaryRows" :key="row.detail" class="feature-item"><XiamiIcon :name="row.icon" :size="22" /><text class="feature-item__title">{{ row.title }}</text><text class="feature-item__detail">{{ row.detail }}</text></view></view>
        <text class="small-note">照片角度会影响比例，结果可以调整。</text>
        <button class="disclosure" :aria-expanded="showCorrections" @tap="registeredUiAction(() => { showCorrections = !showCorrections })"><text>{{ showCorrections ? '收起特征调整' : '调整我的特征' }}</text><XiamiIcon :name="showCorrections ? 'chevron-down' : 'chevron-right'" :size="18" /></button>
        <view v-if="showCorrections" class="feature-edit"><RegisteredInputGuard kind="picker" v-for="field in fields" :key="field.key"><picker :disabled="!isRegistered() || (planning)"   :range="field.labels" :value="Math.max(0, (field.values as readonly string[]).indexOf(features[field.key]))" @change="registeredUiAction(() => { updateFeature(field.key, $event) })"><view class="picker-value"><text>{{ field.label }}</text><text>{{ featureLabel(field.key) }}</text><XiamiIcon name="chevron-down" tone="muted" :size="16" /></view></picker></RegisteredInputGuard></view>
      </view>
      <view v-if="warnings.length" class="notice"><text v-for="warning in warnings" :key="warning">{{ warning }}</text></view>
      <view class="preference-form">
        <view class="field-heading"><XiamiIcon name="heart" :size="22" /><text>喜欢什么妆感？</text></view>
        <view class="chips"><button :disabled="isRegistered() && (planning)" v-for="word in quickWords" :key="word" class="chip" :class="{ 'chip--active': preference.includes(word) }" @tap="registeredUiAction(() => { addWord(word) })">{{ word }}</button></view>
        <RegisteredInputGuard kind="textarea"><textarea v-model="preference" class="textarea" maxlength="500" placeholder="比如：毕业照想要清透、上镜，不要浓眼线。" aria-label="妆造偏好，可输入关键词或一段话" :disabled="!isRegistered() || (planning)" /></RegisteredInputGuard>
        <text class="input-counter">{{ preference.length }}/500</text>
        <view class="field-heading"><XiamiIcon name="calendar" :size="22" /><text>准备去哪里？</text><text class="optional-label">可选</text></view>
        <view class="chips"><button :disabled="isRegistered() && (planning)" v-for="item in store.config.sceneTags" :key="item" class="chip" :class="{ 'chip--active': scene === item }" :aria-pressed="scene === item" @tap="registeredUiAction(() => { scene = scene === item ? '' : item })">{{ item }}</button></view>
        <RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered() || (planning)" :range="skinLabels" :value="skinOptions.indexOf(skin)" @change="registeredUiAction(() => { skin = skinOptions[Number($event.detail.value)] || 'unsure' })"><view class="skin-picker picker-value"><XiamiIcon name="brush" :size="22" /><text>我的肤感</text><text class="picker-selection">{{ skinLabels[skinOptions.indexOf(skin)] }}</text><XiamiIcon name="chevron-down" tone="muted" :size="18" /></view></picker></RegisteredInputGuard>
        <text class="small-note">肤感由你确认，自拍不判断肤质或皮肤问题。</text>
        <view class="agent-choice"><button class="consent-row" role="checkbox" :aria-checked="useAi" :disabled="isRegistered() && (planning || withdrawing)" @tap="registeredUiAction(toggleAi, $event)"><view class="consent-check" aria-hidden="true" :class="{ 'consent-check--active': useAi }"><XiamiIcon v-if="useAi" name="check" tone="white" :size="15" /></view><view><text>单独授权 AI 细化建议</text><text class="small-note">将特征摘要与偏好交给服务端及已披露的 AI 服务商，自拍不发送。</text></view></button><view v-if="!status.configured" class="agent-status"><BrandLoading v-if="statusLoading" variant="inline" label="正在检查 AI 服务" /><text v-else>{{ statusMessage }}</text><button class="text-action" :disabled="isRegistered() && (statusLoading)" @tap="registeredUiAction(loadStatus, $event)">重试</button></view></view>
        <MakeupToolButton :loading="planning" loading-label="正在生成妆造建议" @tap="registeredUiAction(makePlan, $event)"><XiamiIcon name="sparkle" tone="white" :size="20" />{{ useAi ? '生成 AI 妆造建议' : '生成妆造建议' }}</MakeupToolButton>
      </view>
    </template>

    <template v-if="step === 3 && result">
      <view class="plan-intro"><text class="status">{{ result.source === 'ai' ? 'AI生成建议 · DeepSeek' : '本地建议 · 规则生成' }}</text><text class="plan-interpretation">{{ result.interpretation }}</text><text class="small-note">{{ result.notice }}</text></view>
      <view class="feature-notes"><XiamiIcon name="user" :size="20" /><view><text v-for="note in result.featureNotes" :key="note">{{ note }}</text></view></view>
      <view v-for="(item, index) in result.recommendations" :key="item.styleId" class="style-plan">
        <view class="style-plan__cover"><button v-if="referenceWork(item)" class="reference-image" :aria-label="'查看参考作品：' + referenceWork(item)!.title" @tap="registeredUiAction(() => { openReference(referenceWork(item)!.id) })"><image :src="referenceWork(item)!.image" mode="aspectFill" /><text>参考作品</text></button><image v-else src="/static/style/face-guide.png" class="style-plan__drawing" mode="aspectFit" aria-label="妆造风格示意" /><view class="style-plan__heading"><text class="small-kicker">{{ `STYLE 0${index + 1}` }}</text><text class="style-plan__title" role="heading" aria-level="2">{{ item.title }}</text><text class="style-plan__reason">{{ item.reason }}</text></view></view>
        <view class="plan-tags"><text v-for="word in item.keywords" :key="word">{{ word }}</text></view>
        <button class="disclosure" :aria-expanded="expanded.includes(item.styleId)" @tap="registeredUiAction(() => { toggleDetails(item.styleId) })"><text>妆面怎么搭</text><XiamiIcon :name="expanded.includes(item.styleId) ? 'chevron-down' : 'chevron-right'" :size="18" /></button>
        <view v-if="expanded.includes(item.styleId)" class="plan-tips"><text v-for="(tip, tipIndex) in item.tips" :key="tip"><text class="tip-number">{{ tipIndex + 1 }}</text>{{ tip }}</text></view>
        <view class="plan-actions"><MakeupToolButton :variant="index === 0 ? 'primary' : 'secondary'" @tap="registeredUiAction(() => { discover(item, 'works') })">看同类作品<XiamiIcon name="arrow-right" :tone="index === 0 ? 'white' : 'primary'" :size="18" /></MakeupToolButton><button class="text-action" @tap="registeredUiAction(() => { discover(item, 'artists') })">找化妆师<XiamiIcon name="chevron-right" :size="16" /></button></view><MakeupToolButton variant="secondary" @tap="registeredUiAction(() => { openDemand(item.catalogStyle) })">用此风格整理需求</MakeupToolButton>
      </view>
      <view v-if="!result.recommendations.length" class="empty-plan"><XiamiIcon name="edit" :size="32" /><text>暂未找到符合偏好的风格，调整描述再试试。</text></view>
      <view class="result-footer"><MakeupToolButton variant="secondary" @tap="registeredUiAction(editPreference, $event)">调整偏好</MakeupToolButton><MakeupToolButton variant="text" @tap="registeredUiAction(() => { openDemand('') })">继续整理预约需求</MakeupToolButton><text class="small-note">喜欢的作品 → 微信沟通 → 回来预约</text><button class="text-action clear-action" @tap="clearSession">清除本次自拍与建议</button></view>
    </template>

    <view v-if="message" class="form-error" role="alert">{{ message }}</view>
    <view v-if="faceReceipt || aiReceipt || pendingWithdrawals.length" class="consent-withdrawal"><text class="small-note">本次同意只用于对应功能，不代表已实名核验年龄。撤回后停止后续处理；已发生的必要处理记录依法保留。</text><MakeupToolButton variant="text" :loading="withdrawing" loading-label="正在记录撤回" @tap="registeredUiAction(withdrawStyleConsent, $event)">{{ pendingWithdrawals.length ? '重试记录撤回' : '撤回本次授权并清除' }}</MakeupToolButton></view>
    <view class="privacy-details"><button class="disclosure" :aria-expanded="showPrivacy" @tap="showPrivacy = !showPrivacy"><XiamiIcon name="shield" tone="muted" :size="18" /><text>数据如何处理</text><XiamiIcon :name="showPrivacy ? 'chevron-down' : 'chevron-right'" tone="muted" :size="16" /></button><view v-if="showPrivacy" class="privacy-details__body"><text>只分析你主动拍摄的单人自拍。照片和关键点在本机临时处理，不上传、不做身份匹配、不存入个人资料；重新开始或离开页面时清除。</text><text>形态是可见比例的参考，不是外貌评价。肤质、肤色冷暖和健康情况不由自拍判断。网页端首次使用会加载本地 MediaPipe 模型；微信端使用 VisionKit，需支持的真机。</text><text>AI 默认关闭。主动勾选后，只把已确认的特征选项、偏好文字、场景和自述肤感发给服务端及 DeepSeek。请勿输入联系方式或其他隐私。AI 失败会明确切换为本地建议。</text><text>建议供沟通参考，你可以自由选择任意风格。不会自动预约、分享自拍或建立客户档案。</text></view></view>
    <LegalConsentDialog v-if="legalScene" :key="legalScene" :scene="legalScene" @accept="registeredUiAction(acceptLegalConsent, $event)" @cancel="cancelLegalConsent" />
  </view>
</template>

<style scoped lang="scss">
.style-page { padding-bottom: calc(32px + var(--makeup-safe-bottom)); }
.style-steps { display: flex; padding: 0 0 28rpx; gap: 24rpx; border-bottom: 1px solid var(--makeup-border); }
.style-step { flex: 1; display: flex; align-items: center; gap: 12rpx; color: var(--makeup-secondary); font-size: 14px; }
.style-step > text:first-child { font-size: 12px; letter-spacing: 1px; }
.style-step--active { color: var(--makeup-primary); font-weight: 700; }
.style-step--done { color: var(--makeup-text); }
.selfie-guide { padding: 12rpx 0 36rpx; display: flex; flex-direction: column; align-items: center; }
.selfie-guide__image { width: 330rpx; height: 330rpx; }
.selfie-guide__title { font-size: 17px; font-weight: 600; line-height: 1.6; text-align: center; }
.photo-hints { display: flex; gap: 24rpx; margin-top: 18rpx; color: var(--makeup-secondary); font-size: 14px; }
.photo-hints > text + text { padding-left: 24rpx; border-left: 1px solid var(--makeup-border); }
.consent-row { width: 100%; min-height: 44px !important; margin: 0; padding: 16rpx 0; display: flex; align-items: center; gap: 16rpx; background: transparent; color: var(--makeup-text); font-size: 15px; text-align: left; line-height: 1.5; }
.consent-row[disabled] { color: var(--makeup-secondary); opacity: .7; }
.consent-check { width: 20px; height: 20px; flex: none; border: 1px solid var(--makeup-secondary); border-radius: 5px; display: flex; justify-content: center; align-items: center; }
.consent-check--active { border-color: var(--makeup-primary); background: var(--makeup-primary); }
.privacy-caption { margin: 20rpx 0 8rpx; display: flex; align-items: center; justify-content: center; gap: 8rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.7; }
.small-note { display: block; color: var(--makeup-secondary); font-size: 13px; line-height: 1.65; }
.camera-preview { margin-top: 28rpx; background: #302a2d; border-radius: 12px; overflow: hidden; }
.camera-preview__video { height: 600rpx; max-height: 50vh; }
.camera-preview__hint { display: block; padding: 20rpx; color: #fffcfa; font-size: 14px; text-align: center; }
.camera-actions { margin-top: 24rpx; }
.face-summary { margin-top: 28rpx; padding: 28rpx; }
.face-summary__top { display: flex; gap: 24rpx; align-items: center; }
.face-summary__photo { width: 120rpx; height: 144rpx; border-radius: 8px; flex: none; background: var(--makeup-bg); }
.face-summary__label { display: block; margin-top: 8rpx; font-size: 14px; line-height: 1.6; }
.small-kicker { color: var(--makeup-primary); font-size: 11px; letter-spacing: 1.2px; line-height: 1.5; }
.text-action { min-height: 44px !important; margin: 0; padding: 8rpx 0; display: inline-flex; align-items: center; justify-content: center; gap: 8rpx; background: transparent; color: var(--makeup-primary); font-size: 14px; line-height: 1.5; }
.feature-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16rpx; margin: 24rpx 0; padding: 24rpx 0; border-top: 1px solid var(--makeup-border); border-bottom: 1px solid var(--makeup-border); }
.feature-item { display: flex; flex-direction: column; align-items: flex-start; gap: 10rpx; }
.feature-item__title { font-size: 14px; font-weight: 600; line-height: 1.6; }
.feature-item__detail { color: var(--makeup-secondary); font-size: 12px; line-height: 1.6; }
.disclosure { width: 100%; min-height: 44px !important; margin: 0; padding: 16rpx 0; display: flex; align-items: center; gap: 12rpx; background: transparent; color: var(--makeup-secondary); font-size: 14px; text-align: left; line-height: 1.5; }
.disclosure > text { flex: 1; }
.picker-value { min-height: 48px; display: flex; align-items: center; gap: 16rpx; border-bottom: 1px solid var(--makeup-border); font-size: 15px; }
.feature-edit .picker-value > text:first-child { flex: 1; }
.feature-edit .picker-value > text:nth-child(2) { color: var(--makeup-primary); }
.preference-form { padding-top: 32rpx; }
.field-heading { display: flex; align-items: center; gap: 16rpx; margin: 12rpx 0 20rpx; font-size: 17px; font-weight: 600; }
.optional-label { margin-left: auto; color: var(--makeup-secondary); font-size: 13px; font-weight: 400; }
.chips { gap: 12rpx; margin: 0 0 24rpx; }
.chip { font-size: 14px; }
.textarea { min-height: 120px; }
.input-counter { display: block; margin: 8rpx 0 28rpx; color: var(--makeup-secondary); text-align: right; font-size: 12px; }
.skin-picker { margin-bottom: 12rpx; border-top: 1px solid var(--makeup-border); min-height: 60px; }
.picker-selection { margin-left: auto; color: var(--makeup-primary); }
.agent-choice { margin: 28rpx 0; padding: 24rpx 0; border-top: 1px solid var(--makeup-border); border-bottom: 1px solid var(--makeup-border); }
.agent-choice .small-note { margin-top: 8rpx; }
.agent-status { display: flex; align-items: center; gap: 12rpx; color: var(--makeup-secondary); font-size: 12px; }
.plan-intro { margin-top: 28rpx; }
.plan-interpretation { display: block; margin: 20rpx 0 12rpx; font-size: 16px; line-height: 1.7; }
.feature-notes { display: flex; align-items: flex-start; gap: 16rpx; margin: 28rpx 0; color: var(--makeup-secondary); }
.feature-notes text { display: block; font-size: 13px; line-height: 1.8; }
.style-plan { padding: 32rpx 0; border-top: 1px solid var(--makeup-border); }
.style-plan__cover { display: flex; align-items: center; gap: 24rpx; }
.reference-image { position: relative; width: 180rpx; height: 216rpx; flex: none; padding: 0; margin: 0; overflow: hidden; border-radius: 8px; background: var(--makeup-card); }
.reference-image image { width: 100%; height: 100%; }
.reference-image > text { position: absolute; bottom: 8rpx; left: 8rpx; padding: 4rpx 8rpx; border-radius: 4px; background: var(--makeup-card); color: var(--makeup-secondary); font-size: 10px; line-height: 1.5; }
.style-plan__drawing { width: 180rpx; height: 216rpx; flex: none; border-radius: 8px; background: var(--makeup-card); }
.style-plan__heading { flex: 1; min-width: 0; }
.style-plan__title { display: block; margin: 10rpx 0 12rpx; font-size: 20px; line-height: 1.5; font-weight: 650; }
.style-plan__reason { font-size: 15px; line-height: 1.7; }
.plan-tags { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 20rpx; color: var(--makeup-secondary); font-size: 12px; }
.plan-tags > text { padding: 4rpx 12rpx; background: var(--makeup-card); border: 1px solid var(--makeup-border); border-radius: 4px; }
.plan-tips { display: flex; flex-direction: column; gap: 16rpx; padding: 8rpx 0 24rpx; }
.plan-tips > text { display: flex; gap: 16rpx; color: var(--makeup-secondary); font-size: 15px; line-height: 1.75; }
.tip-number { color: var(--makeup-primary); flex: none; }
.plan-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 24rpx; align-items: center; }
.result-footer { border-top: 1px solid var(--makeup-border); padding-top: 32rpx; text-align: center; }
.clear-action { margin-top: 16rpx; }
.empty-plan { display: flex; gap: 20rpx; padding: 32rpx 0; font-size: 15px; line-height: 1.7; }
.privacy-details { margin-top: 28rpx; border-top: 1px solid var(--makeup-border); }
.privacy-details__body { display: flex; flex-direction: column; gap: 16rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.8; }
@media (max-width: 340px) { .face-summary { padding: 24rpx; } .style-plan__cover { gap: 20rpx; } .style-plan__title { font-size: 18px; } .plan-actions { gap: 16rpx; } }
@media (max-height: 640px) { .selfie-guide__image { width: 270rpx; height: 270rpx; } .selfie-guide { padding-bottom: 24rpx; } }
</style>

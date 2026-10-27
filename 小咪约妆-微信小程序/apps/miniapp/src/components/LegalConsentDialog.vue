<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { LegalConsentReceipt, LegalScene, LegalServiceStatus } from '@makeup-tool/contracts'
import { getLegalDocument } from '@makeup-tool/validation'
import ConsentCheckbox from './ConsentCheckbox.vue'
import MakeupToolButton from './MakeupToolButton.vue'
import XiamiIcon from './XiamiIcon.vue'
import BrandLoading from './BrandLoading.vue'
import { createLegalConsent, getLegalServiceStatus } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'

const props = withDefaults(defineProps<{ scene: LegalScene; cancelLabel?: string }>(), { cancelLabel: '暂不同意，返回' })
const emit = defineEmits<{ accept: [receipt: LegalConsentReceipt]; cancel: [] }>()
const store = useMakeupToolStore()
const documentContent = computed(() => getLegalDocument(props.scene))
const declarations = reactive({ adult: false, terms: false, data: false })
const status = ref<LegalServiceStatus>()
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const sessionGeneration = store.getSessionGeneration()
const ready = computed(() => Boolean(status.value?.ready && (props.scene !== 'STYLE_AI_SUMMARY' || status.value.aiReady)))
const accepted = computed(() => declarations.adult && declarations.terms && declarations.data)
let active = true
let revision = 0

function isCurrent(request: number)
{
  return active && request === revision && store.isSessionCurrent(sessionGeneration)
}

function cancel()
{
  revision++
  emit('cancel')
}

async function loadStatus()
{
  const request = ++revision
  declarations.adult = false
  declarations.terms = false
  declarations.data = false
  status.value = undefined
  loading.value = true
  error.value = ''
  try
  {
    const result = await getLegalServiceStatus()
    if (isCurrent(request)) status.value = result
  }
  catch (cause)
  {
    if (isCurrent(request)) error.value = cause instanceof Error ? cause.message : '协议服务暂不可用，请重试。'
  }
  finally
  {
    if (isCurrent(request)) loading.value = false
  }
}

async function confirm()
{
  if (saving.value || loading.value || error.value || !ready.value || !accepted.value) return
  const request = ++revision
  saving.value = true
  error.value = ''
  const content = documentContent.value
  try
  {
    const receipt = await createLegalConsent({ scene: props.scene, documentId: content.id, version: content.version, contentHash: content.contentHash, serviceContextHash: status.value!.serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat' })
    if (isCurrent(request)) emit('accept', receipt)
  }
  catch (cause)
  {
    if (isCurrent(request)) error.value = cause instanceof Error ? cause.message : '确认未保存，请重试。'
  }
  finally
  {
    if (isCurrent(request)) saving.value = false
  }
}

let opener: HTMLElement | null = null
let priorOverflow = ''

function handleKeydown(event: KeyboardEvent)
{
  if (event.defaultPrevented) return
  if (event.key === 'Escape')
  {
    event.preventDefault()
    cancel()
    return
  }
  if (!event.repeat && ['Enter', ' '].includes(event.key) && event.target instanceof HTMLElement)
  {
    const button = event.target.closest<HTMLElement>('uni-button')
    if (button && document.querySelector('.legal-consent-dialog')?.contains(button) && !button.hasAttribute('disabled'))
    {
      event.preventDefault()
      event.stopPropagation()
      button.click()
    }
    return
  }
  if (event.key !== 'Tab') return
  const dialog = document.querySelector<HTMLElement>('.legal-consent-dialog')
  const controls = Array.from(dialog?.querySelectorAll<HTMLElement>('[tabindex="0"],button:not([disabled]),input:not([disabled])') || []).filter(item => item.getClientRects().length && item.getAttribute('aria-disabled') !== 'true')
  const first = controls[0]
  const last = controls.at(-1)
  if (!first || !last)
  {
    event.preventDefault()
    dialog?.focus()
    return
  }
  if (!dialog?.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last)
  {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

onMounted(async () =>
{
  void loadStatus()
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  priorOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', handleKeydown)
  await nextTick()
  document.querySelector<HTMLElement>('.legal-consent-dialog')?.focus()
})

onBeforeUnmount(() =>
{
  active = false
  revision++
  if (typeof document !== 'undefined' && typeof window !== 'undefined')
  {
    document.removeEventListener('keydown', handleKeydown)
    document.body.style.overflow = priorOverflow
    if (opener?.isConnected) void nextTick(() => opener?.focus())
  }
})
</script>

<template>
  <view class="legal-consent-mask" @tap="cancel">
    <view class="legal-consent-dialog" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="legal-consent-title" :aria-busy="loading || saving" @tap.stop>
      <view class="legal-consent-heading"><view><text id="legal-consent-title" role="heading" aria-level="2">{{ documentContent.title }}</text><text>仅面向年满18周岁用户 · 逐项确认</text></view><button role="button" tabindex="0" aria-label="关闭协议，暂不同意" @tap="cancel"><XiamiIcon name="close" :size="22" /></button></view>
      <scroll-view scroll-y class="legal-consent-content" :show-scrollbar="true">
        <text class="legal-consent-summary">{{ documentContent.summary }}</text>
        <view v-for="section in documentContent.sections" :key="section.title" class="legal-consent-section" :class="{ 'legal-consent-section--important': section.important }"><text role="heading" aria-level="3">{{ section.title }}</text><text v-for="paragraph in section.paragraphs" :key="paragraph">{{ paragraph }}</text></view>
        <view class="legal-consent-provider"><text>协议版本：{{ documentContent.version }}</text><template v-if="status?.recordMode === 'device-demo'"><text>本机演示：确认记录仅保存在当前设备并按演示账户隔离，不形成服务器签约记录；演示不发送远程AI请求。</text></template><template v-else-if="status"><text>运营主体：{{ status.operatorName || '尚未公示' }}</text><text>联系渠道：{{ status.contact || '尚未公示' }}</text><template v-if="scene === 'STYLE_AI_SUMMARY'"><text>AI处理方：{{ status.aiProviderName || '尚未公示' }}</text><text>AI联系渠道：{{ status.aiProviderContact || '尚未公示' }}</text><text>数据处理区域：{{ status.aiDataRegion === 'CN' ? '中国境内' : '尚未公示' }}</text></template></template></view>
        <view class="legal-consent-checks"><ConsentCheckbox v-for="declaration in documentContent.declarations" :key="declaration.id" :registration-required="true" v-model="declarations[declaration.id]">{{ declaration.label }}</ConsentCheckbox></view>
      </scroll-view>
      <view class="legal-consent-actions"><BrandLoading v-if="loading" variant="inline" label="正在核对协议服务" /><text v-else-if="status && !ready" class="legal-consent-error" role="status">{{ status.recordMode === 'device-demo' && scene === 'STYLE_AI_SUMMARY' ? '本机演示仅使用本地规则，无需授权远程AI。' : '运营及数据处理信息尚未完成公示，此功能暂不可用。可返回浏览或自主填写。' }}</text><text v-if="error" class="legal-consent-error" role="alert">{{ error }}</text><button v-if="!loading && (!ready || error)" class="legal-consent-retry" role="button" :tabindex="saving ? -1 : 0" :disabled="saving" @tap="loadStatus">重新检查</button><MakeupToolButton role="button" :tabindex="loading || saving || !ready || !accepted ? -1 : 0" :loading="saving" loading-label="正在保存本次单独同意" :disabled="loading || Boolean(error) || !ready || !accepted" @tap="confirm">逐项确认并继续</MakeupToolButton><MakeupToolButton role="button" tabindex="0" variant="text" @tap="cancel">{{ cancelLabel }}</MakeupToolButton></view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.legal-consent-mask { position: fixed; z-index: 110; inset: 0; bottom: var(--window-bottom, 0px); display: flex; align-items: flex-end; justify-content: center; background: rgba(48, 42, 45, .3); }
.legal-consent-dialog { width: 100%; max-width: 680px; height: min(94vh, calc(100vh - var(--window-bottom, 0px))); display: flex; flex-direction: column; box-sizing: border-box; background: var(--makeup-bg); border: 1px solid var(--makeup-border); border-radius: 16px 16px 0 0; overflow: hidden; outline: none; }
.legal-consent-heading { display: flex; align-items: center; gap: 12px; padding: 16px; border-bottom: 1px solid var(--makeup-border); }
.legal-consent-heading > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.legal-consent-heading > view > text:first-child { font-size: 18px; font-weight: 700; line-height: 1.5; }
.legal-consent-heading > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.legal-consent-heading > button { flex: none; min-width: 44px; min-height: 44px; margin: 0; padding: 8px; display: flex; align-items: center; justify-content: center; color: var(--makeup-secondary); background: transparent; }
.legal-consent-content { min-height: 0; height: 0; flex: 1; padding: 0 16px; box-sizing: border-box; overflow: hidden; }
.legal-consent-summary { display: block; margin: 16px 0; font-size: 14px; line-height: 1.8; }
.legal-consent-section { margin: 16px 0; font-size: 13px; line-height: 1.8; }
.legal-consent-section > text { display: block; margin-top: 8px; overflow-wrap: anywhere; }
.legal-consent-section > text:first-child { color: var(--makeup-text); font-size: 15px; font-weight: 650; }
.legal-consent-section--important { padding: 12px; background: var(--makeup-soft); border-left: 3px solid var(--makeup-primary); }
.legal-consent-provider { display: flex; flex-direction: column; gap: 8px; padding: 12px 0; color: var(--makeup-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.legal-consent-checks { padding: 8px 0; border-top: 1px solid var(--makeup-border); font-size: 13px; line-height: 1.8; }
.legal-consent-actions { position: relative; flex: none; padding: 12px 16px calc(8px + var(--makeup-safe-bottom)); border-top: 1px solid var(--makeup-border); background: var(--makeup-bg); }
.legal-consent-error { display: block; margin-bottom: 8px; color: var(--makeup-error); font-size: 13px; line-height: 1.6; }
.legal-consent-retry { min-height: 44px; padding: 8px 0; margin: 0; background: transparent; color: var(--makeup-primary); font-size: 13px; }
@media (min-width: 768px) { .legal-consent-mask { align-items: center; padding: 24px; } .legal-consent-dialog { height: 90vh; border-radius: 16px; } }
</style>

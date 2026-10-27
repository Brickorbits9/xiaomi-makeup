<script setup lang="ts">
import { registeredUiAction } from '@/utils/registeredUi'
import { ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { useAccountDraftReset } from '@/utils/accountDraft'
import { isRegistered } from '@/utils/authAccess'
import { assertActiveLegalConsent } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import LegalConsentDialog from './LegalConsentDialog.vue'

import XiamiIcon from './XiamiIcon.vue'
import InfoNote from './InfoNote.vue'
import type { LegalConsentReceipt, PublicContact } from '@makeup-tool/contracts'
const props = defineProps<{ contact?: PublicContact }>()
const store = useMakeupToolStore()
const pendingContact = ref<{ kind: 'wechat' | 'phone'; value: string }>()
useAccountDraftReset(() => store.account, cancelLegalConsent)
watch(() => `${props.contact?.wechatId || ''}:${props.contact?.phone || ''}`, cancelLegalConsent)
onHide(cancelLegalConsent)

function requestContact(kind: 'wechat' | 'phone')
{
  const value = kind === 'wechat' ? props.contact?.wechatId : props.contact?.phone
  if (value) pendingContact.value = { kind, value }
}
function cancelLegalConsent()
{
  pendingContact.value = undefined
}
function acceptContactConsent(receipt: LegalConsentReceipt)
{
  const action = pendingContact.value
  if (!action || !isRegistered() || receipt.scene !== 'BOOKING_SERVICE') return
  try
  {
    assertActiveLegalConsent(receipt.id, 'BOOKING_SERVICE')
    pendingContact.value = undefined
    if (action.kind === 'wechat') copyWechat(action.value)
    else callPhone(action.value)
  }
  catch
  {
    uni.showToast({ title: '本次同意无效，请重新阅读并确认', icon: 'none' })
  }
}

function copyWechat(value: string) {
  const options = { data: value, success: () => uni.showToast({ title: '微信号已复制', icon: 'success' as const }), fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' as const }) }
  if (typeof wx !== 'undefined' && typeof wx.setClipboardData === 'function') wx.setClipboardData(options)
  else uni.setClipboardData(options)
}
function callPhone(value: string) {
  const options = { phoneNumber: value, fail: (error: unknown) => { if (!String((error as { errMsg?: string }).errMsg || '').includes('cancel')) uni.showToast({ title: '暂时无法拨打，请稍后重试', icon: 'none' }) } }
  if (typeof wx !== 'undefined' && typeof wx.makePhoneCall === 'function') wx.makePhoneCall(options)
  else uni.makePhoneCall(options)
}
</script>
<template>
  <view class="contact surface">
    <view class="contact__heading"><XiamiIcon name="phone" :size="24" /><view><text class="contact__title">联系化妆师</text><text class="contact__subtitle">本人授权公开</text></view></view>
    <view v-if="contact?.wechatId || contact?.phone" class="contact__actions">
      <button v-if="contact?.wechatId" class="contact__primary" @tap="registeredUiAction(() => { requestContact('wechat') })">阅读风险后复制微信号</button>
      <button v-if="contact?.phone" class="contact__secondary" @tap="registeredUiAction(() => { requestContact('phone') })">阅读风险后拨打电话</button>
    </view>
    <text v-else class="contact__empty">该化妆师暂未公开联系方式。</text>
    <InfoNote title="联系须知">具体档期、价格、服务内容和取消约定请双方确认；线下服务存在过敏、卫生和人身财产风险。平台依法履行信息与投诉处理等责任。外部联系前的确认不替代本次预约提交前的单独确认。</InfoNote>
    <LegalConsentDialog v-if="pendingContact" scene="BOOKING_SERVICE" @accept="registeredUiAction(acceptContactConsent, $event)" @cancel="cancelLegalConsent" />
  </view>
</template>
<style scoped lang="scss">
.contact { padding: 28rpx; }
.contact__heading { display: flex; align-items: center; gap: 20rpx; }

.contact__title, .contact__subtitle, .contact__empty, .contact__notice { display: block; }
.contact__title { font-size: 16px; font-weight: 750; }
.contact__subtitle { color: var(--makeup-secondary); font-size: 13px; }
.contact__actions { margin-top: 24rpx; display: flex; gap: 16rpx; }
.contact__actions button { min-height: 92rpx; margin: 0; border-radius: 24rpx; flex: 1; font-size: 14px; font-weight: 700; }
.contact__primary { background: var(--makeup-sage); color: var(--makeup-card); }
.contact__secondary { border: 1px solid var(--makeup-border); background: transparent; color: var(--makeup-primary); }
.contact__empty { margin-top: 24rpx; padding: 22rpx; border-radius: 20rpx; background: var(--makeup-sky-soft); color: var(--makeup-secondary); font-size: 14px; }
.contact__notice { margin-top: 22rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.65; }
</style>

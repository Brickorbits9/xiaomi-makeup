<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { UserRole } from '@makeup-tool/contracts'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import PageIntro from '@/components/PageIntro.vue'
import BrandSignature from '@/components/BrandSignature.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import { runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { completeLogin } from '@/utils/authAccess'
import { navigate } from '@/utils/navigation'
// #ifdef H5
import WebLoginForm from '@/components/WebLoginForm.vue'
// #endif

const store = useMakeupToolStore()
const client = ref<'consumer' | 'artist'>('consumer')
const method = ref<'wechat' | 'phone'>('wechat')
const phone = ref(''), consent = ref(false), busy = ref(false), error = ref(''), returnTo = ref(''), preparedClient = ref('')
const phoneVerified = ref(false)
watch(phone, () => { phoneVerified.value = false })
const prepared = computed(() => store.signedIn && preparedClient.value === client.value)
const phoneReady = computed(() => prepared.value && store.registered)
const clientName = computed(() => client.value === 'artist' ? '化妆师端' : '消费者端')
const phoneExpected = computed(() => method.value === 'phone' ? phone.value.trim() : undefined)
const nativeLoginAvailable = ref(runtimeConfig.isDemo)
let visible = true, revision = 0, completing = false
onShow(() => { visible = true })
onHide(() => { visible = false; revision++ })
onUnload(() => { visible = false; revision++; if (!completing) store.cancelLoginAttempt() })
// #ifdef MP-WEIXIN
nativeLoginAvailable.value = true
// #endif
onLoad((query) => {
  client.value = query?.intent === 'artist' ? 'artist' : query?.intent === 'consumer' ? 'consumer' : store.sessionRole === UserRole.PUBLISHER ? 'artist' : 'consumer'
  returnTo.value = typeof query?.returnTo === 'string' ? query.returnTo : ''
  if (store.registered && (store.sessionRole === UserRole.ADMIN || (store.sessionRole === UserRole.PUBLISHER) === (client.value === 'artist'))) preparedClient.value = client.value
})
function chooseClient(value: 'consumer' | 'artist') { if (!busy.value) { if (value !== client.value) phoneVerified.value = false; client.value = value; error.value = ''; revision++ } }
function chooseMethod(value: 'wechat' | 'phone') { if (!busy.value) { if (value !== method.value) phoneVerified.value = false; method.value = value; error.value = ''; revision++ } }
function finish(currentRevision = revision) {
  if (!visible || currentRevision !== revision) return
  completing = store.registered
  if (!completeLogin(returnTo.value)) completing = false
}
function validate() {
  error.value = ''
  if (!consent.value) { error.value = '请先阅读并同意隐私说明。'; return false }
  if (method.value === 'phone' && !/^1[3-9]\d{9}$/.test(phone.value.trim())) { error.value = '请输入正确的 11 位手机号。'; return false }
  return true
}
async function login() {
  if (busy.value || !validate()) return
  if (!nativeLoginAvailable.value) { error.value = '请在微信小程序内完成登录与号码验证。'; return }
  busy.value = true
  const currentRevision = revision
  try { await store.signInForClient(client.value, { verifyPhone: method.value === 'phone' }); if (visible && currentRevision === revision) { preparedClient.value = client.value; if (store.registered && method.value === 'wechat') finish(currentRevision) } }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '登录失败，请重试。' }
  finally { busy.value = false }
}
async function bind(event: { detail?: { code?: string } }) {
  if (busy.value || !validate()) return
  const code = event.detail?.code
  if (!code) { error.value = '尚未授权手机号，请重新点击验证。'; return }
  busy.value = true
  const currentRevision = revision
  try { await store.bindPhone(code, phoneExpected.value); phoneVerified.value = true; finish(currentRevision) }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '号码验证失败，请重试。' }
  finally { busy.value = false }
}
async function demoBind() {
  if (busy.value || !validate()) return
  busy.value = true
  try { store.bindPhoneDemo(phoneExpected.value || '13800000000'); phoneVerified.value = true; finish() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '演示绑定失败，请重试。' }
  finally { busy.value = false }
}
function continueUse() { if (!busy.value && validate()) finish() }
</script>

<template>
  <!-- #ifdef H5 -->
  <WebLoginForm :intent="client" :return-to="returnTo" />
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="page login-page">
    <MakeupToolHeader back title="登录 / 注册" />
    <view class="login-brand"><BrandSignature layout="inline" /></view>
    <PageIntro kicker="WELCOME TO XIAMI" title="选择你的客户端" description="首次登录即注册，验证后开启服务。" />
    <view class="client-options" role="radiogroup" aria-label="选择客户端">
      <button class="client-choice client-choice--consumer" :class="{ 'client-choice--selected': client === 'consumer' }" role="radio" :aria-checked="client === 'consumer'" :disabled="busy" @tap="chooseClient('consumer')"><view class="client-choice__top"><XiamiIcon name="user" :size="28" /><XiamiIcon v-if="client === 'consumer'" name="check" :size="18" /></view><text class="client-choice__name">消费者端</text><text class="client-choice__hint">找灵感 · 约妆造</text></button>
      <button class="client-choice client-choice--artist" :class="{ 'client-choice--selected': client === 'artist' }" role="radio" :aria-checked="client === 'artist'" :disabled="busy" @tap="chooseClient('artist')"><view class="client-choice__top"><XiamiIcon name="brush" :size="28" /><XiamiIcon v-if="client === 'artist'" name="check" :size="18" /></view><text class="client-choice__name">化妆师端</text><text class="client-choice__hint">发作品 · 管档期</text></button>
    </view>
    <view class="login-methods" role="tablist" aria-label="登录方式"><button class="login-method--wechat" role="tab" :aria-selected="method === 'wechat'" :class="{ selected: method === 'wechat' }" :disabled="busy" @tap="chooseMethod('wechat')">微信一键登录</button><button class="login-method--phone" role="tab" :aria-selected="method === 'phone'" :class="{ selected: method === 'phone' }" :disabled="busy" @tap="chooseMethod('phone')">号码绑定登录</button></view>
    <view class="login-form">
      <view v-if="method === 'phone'" class="phone-field"><label for="login-phone" class="field-label">本人手机号</label><view class="phone-input"><XiamiIcon name="phone" :size="20" /><text>+86</text><input id="login-phone" v-model="phone" type="number" maxlength="11" :disabled="busy" placeholder="输入 11 位手机号" aria-label="本人手机号" /></view><text class="login-help">通过微信验证号码归属，无需设置密码。</text></view>
      <view v-else class="wechat-explainer"><XiamiIcon name="user" :size="22" /><view><text>关联微信，验证本人号码</text><text>用于预约联络与账户安全</text></view></view>
      <view class="login-consent"><button class="login-consent__check" role="checkbox" :aria-checked="consent" aria-label="同意隐私说明" :disabled="busy" @tap="consent = !consent"><view :class="{ checked: consent }"><XiamiIcon v-if="consent" name="check" tone="white" :size="14" /></view></button><text>我已阅读并同意</text><button class="login-consent__link" @tap="navigate('/pages/legal/index', { type: 'privacy' })">《隐私说明》</button></view>
      <text v-if="error" class="form-error" role="alert">{{ error }}</text>
      <view v-if="prepared" class="verification-status"><XiamiIcon name="check" :size="18" /><text>{{ phoneReady ? `已绑定 ${store.account?.phoneMasked || '本人手机号'}` : '微信已关联，请完成号码验证' }}</text></view>
      <MakeupToolButton v-if="!prepared" class="login-submit" :loading="busy" @tap="login">{{ runtimeConfig.isDemo ? '演示：关联微信身份' : method === 'wechat' ? '微信一键登录' : '验证号码并登录' }}<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
      <template v-else-if="!phoneReady || (method === 'phone' && !phoneVerified)">
        <MakeupToolButton v-if="runtimeConfig.isDemo" class="login-submit" :loading="busy" @tap="demoBind">演示：完成号码绑定<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
        <template v-else>
          <!-- #ifdef MP-WEIXIN -->
          <button class="phone-authorize login-submit" open-type="getPhoneNumber" :disabled="busy || !consent || (method === 'phone' && !/^1[3-9]\d{9}$/.test(phone.trim()))" :aria-busy="busy" :class="{ 'phone-authorize--busy': busy }" @getphonenumber="bind"><BrandLoading v-if="busy" variant="button" label="正在验证本人手机号" /><template v-else>授权本人手机号并登录<XiamiIcon name="arrow-right" tone="white" :size="18" /></template></button>
          <!-- #endif -->
          <!-- #ifndef MP-WEIXIN -->
          <view class="notice">请在微信小程序内完成手机号验证。</view>
          <!-- #endif -->
        </template>
      </template>
      <MakeupToolButton v-else class="login-submit" :loading="busy" @tap="continueUse">{{ store.sessionRole === UserRole.ADMIN ? '进入管理后台' : `进入${clientName}` }}<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
      <text v-if="runtimeConfig.isDemo" class="login-demo-note">本机演示使用虚拟身份，不代表微信或手机号认证；输入号码不会获得管理权限。</text>
      <text v-else-if="!nativeLoginAvailable" class="login-help">当前为网页预览，请在微信内完成身份验证。</text>
      <text class="login-footer">客户端选择不会公开展示你的个人资料。</text>
    </view>
  </view>
  <!-- #endif -->
</template>

<style scoped lang="scss">
.login-page { max-width: 560px; margin: 0 auto; padding-bottom: calc(32px + var(--makeup-safe-bottom)); }
.login-brand { display: flex; align-items: center; gap: 12rpx; padding-top: 20rpx; }
.client-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24rpx; }
.client-choice { min-height: 136px; margin: 0; padding: 28rpx; display: flex; flex-direction: column; gap: 10rpx; border: 1px solid var(--makeup-border); border-radius: 12px; background: var(--makeup-card); color: var(--makeup-text); text-align: left; line-height: 1.5; }
.client-choice--selected { border-color: var(--makeup-primary); background: var(--makeup-soft); }
.client-choice__top { width: 100%; display: flex; align-items: center; justify-content: space-between; min-height: 36px; margin-bottom: 12rpx; }
.client-choice__name { font-size: 17px; font-weight: 650; }
.client-choice__hint { color: var(--makeup-secondary); font-size: 13px; }
.login-methods { display: flex; gap: 32rpx; margin-top: 40rpx; border-bottom: 1px solid var(--makeup-border); }
.login-methods > button { flex: 1; min-height: 52px; margin: 0; padding: 12rpx 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; color: var(--makeup-secondary); font-size: 15px; line-height: 1.5; }
.login-methods > button.selected { border-color: var(--makeup-primary); color: var(--makeup-primary); font-weight: 650; }
.login-form { padding-top: 12rpx; }
.phone-field .field-label { margin-top: 20rpx; }
.phone-input { display: flex; align-items: center; gap: 16rpx; min-height: 52px; padding: 0 24rpx; border: 1px solid var(--makeup-border); border-radius: 8px; background: var(--makeup-card); }
.phone-input > text { font-size: 15px; color: var(--makeup-secondary); }
.phone-input > input { flex: 1; min-width: 0; height: 52px; font-size: 16px; }
.login-help { display: block; margin-top: 16rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.wechat-explainer { min-height: 88px; display: flex; align-items: center; gap: 20rpx; }
.wechat-explainer > view { display: flex; flex-direction: column; gap: 8rpx; }
.wechat-explainer text:first-child { font-size: 15px; font-weight: 600; }
.wechat-explainer text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.login-consent { display: flex; flex-wrap: wrap; align-items: center; min-height: 44px; margin: 16rpx 0; color: var(--makeup-secondary); font-size: 13px; line-height: 1.5; }
.login-consent__check { display: flex; justify-content: flex-start; align-items: center; min-width: 44px; min-height: 44px; margin: 0; padding: 0; background: transparent; }
.login-consent__check > view { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--makeup-secondary); border-radius: 4px; }
.login-consent__check > view.checked { background: var(--makeup-primary); border-color: var(--makeup-primary); }
.login-consent__link { min-height: 44px; margin: 0; padding: 0 4rpx; display: flex; align-items: center; background: transparent; color: var(--makeup-primary); font-size: 13px; line-height: 1.5; }
.verification-status { display: flex; align-items: center; gap: 12rpx; padding-bottom: 20rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.5; }
.phone-authorize { min-height: 48px; width: 100%; margin: 0; padding: 24rpx; display: flex; align-items: center; justify-content: center; gap: 16rpx; border-radius: 10px; background: var(--makeup-primary); color: var(--makeup-card); font-size: 15px; font-weight: 600; line-height: 1.5; }
.phone-authorize[disabled] { opacity: .5; }
.phone-authorize--busy[disabled] { opacity: 1; background: var(--makeup-card); }
.login-demo-note, .login-footer { display: block; margin-top: 24rpx; color: var(--makeup-secondary); font-size: 12px; line-height: 1.65; }
.login-footer { margin-top: 32rpx; text-align: center; }
.client-choice:active, .phone-authorize:active { opacity: .85; }
button:focus-visible { outline: 2px solid var(--makeup-primary); outline-offset: 3px; }
@media (max-width: 340px) { .client-choice { padding: 24rpx; } .client-choice__name { font-size: 16px; } .login-methods { gap: 16rpx; } }
</style>

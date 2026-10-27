<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UserRole } from '@makeup-tool/contracts'
import { onHide, onShow } from '@dcloudio/uni-app'
import BrandSignature from './BrandSignature.vue'
import BrandLoading from './BrandLoading.vue'
import MakeupToolHeader from './MakeupToolHeader.vue'
import MakeupToolButton from './MakeupToolButton.vue'
import PageIntro from './PageIntro.vue'
import XiamiIcon from './XiamiIcon.vue'
import { runtimeConfig } from '@/services/api'
import { isWebPhoneLoginEnabled, sendWebEmailLoginCode, sendWebLoginCode, sendWebPhoneChangeCode } from '@/services/webAuth'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { completeLogin } from '@/utils/authAccess'
import { navigate } from '@/utils/navigation'

const props = withDefaults(defineProps<{ intent?: 'consumer' | 'artist'; returnTo?: string }>(), { intent: 'consumer', returnTo: '' })
const store = useMakeupToolStore()
const client = ref<'consumer' | 'artist'>(props.intent)
const method = ref<'email' | 'phone'>('email')
const phoneServiceAvailable = runtimeConfig.isDemo || isWebPhoneLoginEnabled()
const email = ref('')
const phone = ref(''), code = ref(''), consent = ref(false), error = ref(''), status = ref('')
const busy = ref(false), sending = ref(false), remaining = ref(0)
const changingPhone = ref(false)
const busyAny = computed(() => busy.value || sending.value)
const emailValid = computed(() => email.value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
const emailMethod = computed(() => !changingPhone.value && method.value === 'email')
const verificationLabel = computed(() => emailMethod.value ? '邮箱' : '短信')
const phoneValid = computed(() => /^1[3-9]\d{9}$/.test(phone.value.trim()))
const codeValid = computed(() => /^\d{6}$/.test(code.value.trim()))
const clientName = computed(() => client.value === 'artist' ? '化妆师端' : '消费者端')
const accountName = computed(() => store.sessionRole === UserRole.ADMIN ? '管理后台' : store.sessionRole === UserRole.PUBLISHER ? '化妆师端' : '消费者端')
let interval: ReturnType<typeof setInterval> | undefined
let disposed = false
let visible = true
onShow(() => { visible = true })
onHide(() => { visible = false })
watch(() => props.intent, value => { if (!busyAny.value) client.value = value })
watch([phone, email], () => { code.value = ''; error.value = ''; status.value = '' })
watch(() => store.account?.id, (value, previous) => { if (value !== previous) { phone.value = ''; email.value = ''; code.value = ''; consent.value = false; error.value = ''; status.value = ''; changingPhone.value = false; remaining.value = 0; if (interval) { clearInterval(interval); interval = undefined } } })
onBeforeUnmount(() => { disposed = true; if (interval) clearInterval(interval) })
function chooseClient(value: 'consumer' | 'artist') { if (!busyAny.value) { client.value = value; error.value = '' } }
function clientKeyboard(event: KeyboardEvent) {
  if (busyAny.value || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  chooseClient(event.key === 'Home' ? 'consumer' : event.key === 'End' ? 'artist' : client.value === 'consumer' ? 'artist' : 'consumer')
  const group = event.currentTarget as HTMLElement
  const next = group.querySelector<HTMLElement>(`[role="radio"][aria-label="${client.value === 'artist' ? '化妆师端' : '消费者端'}"]`)
  next?.focus()
}
function chooseMethod(value: 'email' | 'phone') { if (busyAny.value || value === 'phone' && !phoneServiceAvailable) return; method.value = value; code.value = ''; error.value = ''; status.value = '' }
function validateConsent() {
  if (consent.value) return true
  error.value = changingPhone.value ? '请确认新号码属于本人。' : '请确认已满18周岁并阅读、同意隐私说明。'
  return false
}
function startCountdown(seconds: number) {
  if (interval) clearInterval(interval)
  const until = Date.now() + Math.max(1, Math.min(300, seconds || 60)) * 1000
  const tick = () => { remaining.value = Math.max(0, Math.ceil((until - Date.now()) / 1000)); if (!remaining.value && interval) { clearInterval(interval); interval = undefined } }
  tick(); interval = setInterval(tick, 1000)
}
async function sendCode() {
  if (busyAny.value || remaining.value) return
  error.value = ''; status.value = ''
  if (!validateConsent()) return
  if (emailMethod.value ? !emailValid.value : !phoneValid.value) { error.value = emailMethod.value ? '请输入有效的邮箱地址。' : '请输入正确的 11 位手机号。'; return }
  const sentPhone = phone.value.trim()
  const sentEmail = email.value.trim()
  sending.value = true
  try {
    const result = changingPhone.value ? await sendWebPhoneChangeCode(sentPhone) : emailMethod.value ? await sendWebEmailLoginCode(sentEmail) : await sendWebLoginCode(sentPhone)
    if (disposed) return
    startCountdown(result.cooldownSeconds)
    status.value = emailMethod.value ? '验证码已发送，请查看邮箱和垃圾邮件。' : '验证码已发送，请查看手机短信。'
  } catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : '验证码未发送，请稍后重试。' }
  finally { sending.value = false }
}
async function login() {
  if (busyAny.value) return
  error.value = ''
  if (!validateConsent()) return
  if (emailMethod.value ? !emailValid.value : !phoneValid.value) { error.value = emailMethod.value ? '请输入有效的邮箱地址。' : '请输入正确的 11 位手机号。'; return }
  if (!codeValid.value) { error.value = `请输入${verificationLabel.value}中的 6 位验证码。`; return }
  busy.value = true
  try {
    if (changingPhone.value && store.registered) {
      await store.changeWebPhone(phone.value.trim(), code.value.trim())
      if (!disposed) { changingPhone.value = false; code.value = ''; status.value = '手机号已更新，原资料与预约已保留。' }
      return
    }
    if (emailMethod.value) await store.signInWebEmail(email.value.trim(), code.value.trim(), client.value)
    else await store.signInWebPhone(phone.value.trim(), code.value.trim(), client.value)
    if (!disposed && visible) completeLogin(props.returnTo)
  } catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : '登录失败，请重试。' }
  finally { busy.value = false }
}
function openPhoneChange() {
  if (busyAny.value) return
  changingPhone.value = !changingPhone.value; phone.value = ''; code.value = ''; error.value = ''; status.value = ''; consent.value = false
  remaining.value = 0; if (interval) { clearInterval(interval); interval = undefined }
}
async function demoLogin(role: 'consumer' | 'artist' | 'admin') {
  if (busyAny.value || !runtimeConfig.isDemo) return
  if (!validateConsent()) return
  busy.value = true; error.value = ''
  try {
    if (role === 'admin') store.signInAsAdminDemo()
    else await store.signInForClient(role)
    if (method.value === 'email') store.bindEmailDemo(`${role}@example.invalid`)
    else store.bindPhoneDemo(role === 'artist' ? '13800000001' : role === 'admin' ? '13800000002' : '13800000000')
    if (!disposed && visible) completeLogin(props.returnTo)
  } catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : '演示入口暂不可用。' }
  finally { busy.value = false }
}
</script>

<template>
  <view class="page web-login-page">
    <MakeupToolHeader back :title="store.registered ? '账户与绑定' : '登录 / 注册'" />
    <view class="web-login-brand"><BrandSignature layout="inline" /></view>
    <template v-if="store.registered">
      <PageIntro kicker="YOUR ACCOUNT" title="你的账户" />
      <view class="web-account surface">
        <view class="web-account__heading"><XiamiIcon name="shield" :size="28" /><view><text>{{ store.account?.emailBound ? store.account.emailMasked || '本人邮箱已验证' : store.account?.phoneMasked || '本人手机号已验证' }}</text><text>{{ accountName }} · {{ runtimeConfig.isDemo ? '本机演示身份' : store.account?.emailBound ? '邮箱已验证' : '手机号已验证' }}</text></view></view>
        <view class="web-account__row"><text>邮箱</text><text>{{ store.account?.emailBound ? store.account.emailMasked || '已验证' : '未绑定' }}</text></view>
        <view class="web-account__row"><text>手机号</text><text>{{ store.account?.phoneBound ? store.account.phoneMasked || '已验证' : phoneServiceAvailable ? '未绑定 · 可选' : '验证待开通 · 不影响使用' }}</text></view>
        <view class="web-account__row"><text>微信关联</text><text>{{ store.account?.wechatBound ? '已关联原微信账户' : '未关联' }}</text></view>
        <text class="web-login-help">邮箱验证即可使用预约与发布。{{ phoneServiceAvailable ? '原小程序用户可用原已验证手机号登录，保留原账户资料。' : '原账户暂不自动合并，关联资料可联系平台核验。' }}</text>
      </view>
      <MakeupToolButton class="web-login-submit" :disabled="busyAny" @tap="completeLogin(returnTo)">进入{{ accountName }}<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
      <view class="web-account-actions"><button v-if="!runtimeConfig.isDemo" :disabled="busyAny || !phoneServiceAvailable" @tap="openPhoneChange">{{ !phoneServiceAvailable ? '手机号绑定 · 待开通' : changingPhone ? '收起绑定' : store.account?.phoneBound ? '更换手机号' : '绑定手机号（可选）' }}</button><button :disabled="busyAny" @tap="store.signOut()">切换账号</button></view>
      <view v-if="changingPhone" class="web-login-form web-phone-change" role="form" aria-label="更换本人手机号">
        <text class="web-phone-change__title">验证新手机号</text><text class="web-login-help">验证后更新当前账户，资料、收藏与预约继续保留。</text>
        <label for="web-change-phone" class="field-label">新手机号</label>
        <view class="web-phone-input"><XiamiIcon name="phone" :size="20" /><text>+86</text><input id="web-change-phone" v-model="phone" type="number" inputmode="tel" autocomplete="tel-national" maxlength="11" :disabled="busyAny" placeholder="输入新的本人手机号" aria-label="新手机号" /></view>
        <label for="web-change-code" class="field-label">短信验证码</label>
        <view class="web-code-input"><input id="web-change-code" v-model="code" type="number" inputmode="numeric" autocomplete="one-time-code" maxlength="6" :disabled="busyAny" placeholder="6 位验证码" aria-label="换绑短信验证码" confirm-type="done" @confirm="login" /><button class="web-send-code" :disabled="busyAny || remaining > 0" :aria-busy="sending" @tap="sendCode">{{ sending ? '正在发送' : remaining ? `${remaining} 秒后重发` : '获取验证码' }}</button></view>
        <BrandLoading v-if="sending" variant="inline" label="正在发送验证码" />
        <view class="web-login-consent"><button class="web-login-check" role="checkbox" :aria-checked="consent" aria-label="同意更换本人手机号" :disabled="busyAny" @tap="consent = !consent"><view :class="{ checked: consent }"><XiamiIcon v-if="consent" name="check" tone="white" :size="14" /></view></button><text>我确认此号码属于本人</text></view>
        <MakeupToolButton :loading="busy" :disabled="sending" loading-label="正在更新本人手机号" @tap="login">确认更换手机号</MakeupToolButton>
      </view>
      <text v-if="status" class="web-login-status" role="status">{{ status }}</text><text v-if="error" class="form-error" role="alert">{{ error }}</text>
      <view class="web-login-note"><XiamiIcon name="phone" :size="20" /><text>邮箱已验证即可使用平台服务。微信授权与订阅消息需在小程序完成；原账户关联问题可联系平台核对。</text></view>
    </template>
    <template v-else>
      <PageIntro kicker="WELCOME TO MILOW" title="选择你的客户端" :description="runtimeConfig.isDemo ? '独立演示，不发送邮件或短信。' : '验证邮箱，即可开启服务。'" />
      <text class="web-login-help">本服务仅面向年满18周岁用户。年龄确认属于本人声明，不代表平台已实名核验年龄。</text>
      <view class="web-client-options" role="radiogroup" aria-label="选择客户端" @keydown="clientKeyboard">
        <button class="web-client-choice" :class="{ selected: client === 'consumer' }" role="radio" aria-label="消费者端" :tabindex="client === 'consumer' ? 0 : -1" :aria-checked="client === 'consumer'" :disabled="busyAny" @tap="chooseClient('consumer')"><view><XiamiIcon name="user" :size="28" /><XiamiIcon v-if="client === 'consumer'" name="check" :size="18" /></view><text>消费者端</text><text>找灵感 · 约妆造</text></button>
        <button class="web-client-choice" :class="{ selected: client === 'artist' }" role="radio" aria-label="化妆师端" :tabindex="client === 'artist' ? 0 : -1" :aria-checked="client === 'artist'" :disabled="busyAny" @tap="chooseClient('artist')"><view><XiamiIcon name="brush" :size="28" /><XiamiIcon v-if="client === 'artist'" name="check" :size="18" /></view><text>化妆师端</text><text>发作品 · 管档期</text></button>
      </view>
      <view class="web-method-tabs" role="group" aria-label="选择验证方式">
        <button :class="{ active: method === 'email' }" :aria-pressed="method === 'email'" :disabled="busyAny" @tap="chooseMethod('email')">邮箱验证码</button>
        <button :class="{ active: method === 'phone' }" :aria-pressed="method === 'phone'" :disabled="busyAny || !phoneServiceAvailable" @tap="chooseMethod('phone')">手机号{{ phoneServiceAvailable ? '验证码' : ' · 待开通' }}</button>
      </view>
      <template v-if="runtimeConfig.isDemo">
        <view class="web-demo-note"><XiamiIcon name="shield" :size="22" /><text>{{ method === 'email' ? '邮箱验证演示，不要求绑定手机号。' : '手机号验证演示。' }} 使用虚拟账户与示例数据，不发送验证码。</text></view>
        <view class="web-login-consent"><button class="web-login-check" role="checkbox" :aria-checked="consent" aria-label="确认年满18周岁并同意隐私说明" :disabled="busyAny" @tap="consent = !consent"><view :class="{ checked: consent }"><XiamiIcon v-if="consent" name="check" tone="white" :size="14" /></view></button><text>我确认已满18周岁，已阅读并同意</text><button class="web-login-link" :disabled="busyAny" @tap="navigate('/pages/legal/index', { type: 'privacy' })">《隐私说明》</button></view>
        <MakeupToolButton class="web-login-submit" :loading="busy" loading-label="正在准备演示身份" @tap="demoLogin(client)">体验{{ clientName }}<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
        <MakeupToolButton v-if="runtimeConfig.allowAdminDemo" class="web-login-secondary" variant="secondary" :disabled="busy" @tap="demoLogin('admin')">体验管理后台</MakeupToolButton>
      </template>
      <view v-else class="web-login-form" role="form" :aria-label="`${emailMethod ? '邮箱' : '手机号'}注册与登录`">
        <template v-if="emailMethod"><label for="web-login-email" class="field-label">本人邮箱</label><view class="web-phone-input"><XiamiIcon name="user" :size="20" /><input id="web-login-email" v-model="email" type="text" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" maxlength="254" :disabled="busyAny" placeholder="输入常用邮箱" aria-label="本人邮箱" /></view></template>
        <template v-else><label for="web-login-phone" class="field-label">本人手机号</label>
        <view class="web-phone-input"><XiamiIcon name="phone" :size="20" /><text>+86</text><input id="web-login-phone" v-model="phone" type="number" inputmode="tel" autocomplete="tel-national" maxlength="11" :disabled="busyAny" placeholder="输入 11 位手机号" aria-label="本人手机号" /></view></template>
        <label for="web-login-code" class="field-label">{{ verificationLabel }}验证码</label>
        <view class="web-code-input"><input id="web-login-code" v-model="code" type="number" inputmode="numeric" autocomplete="one-time-code" maxlength="6" :disabled="busyAny" placeholder="6 位验证码" :aria-label="`${verificationLabel}验证码`" confirm-type="done" @confirm="login" /><button class="web-send-code" :disabled="busyAny || remaining > 0" :aria-busy="sending" @tap="sendCode">{{ sending ? '正在发送' : remaining ? `${remaining} 秒后重发` : '获取验证码' }}</button></view>
        <text v-if="status" class="web-login-status" role="status">{{ status }}</text>
        <BrandLoading v-if="sending" variant="inline" label="正在发送验证码" />
        <view class="web-login-consent"><button class="web-login-check" role="checkbox" :aria-checked="consent" aria-label="确认年满18周岁并同意隐私说明" :disabled="busyAny" @tap="consent = !consent"><view :class="{ checked: consent }"><XiamiIcon v-if="consent" name="check" tone="white" :size="14" /></view></button><text>我确认已满18周岁，已阅读并同意</text><button class="web-login-link" :disabled="busyAny" @tap="navigate('/pages/legal/index', { type: 'privacy' })">《隐私说明》</button></view>
        <MakeupToolButton class="web-login-submit" :loading="busy" :disabled="sending" :loading-label="`正在验证本人${emailMethod ? '邮箱' : '手机号'}`" @tap="login">验证并进入{{ clientName }}<XiamiIcon name="arrow-right" tone="white" :size="18" /></MakeupToolButton>
        <text class="web-login-help">首次验证即注册，无需强制绑定手机号。{{ phoneServiceAvailable ? '原小程序用户可用原已验证手机号登录，保留原账户资料。' : '原账户暂不自动合并，关联资料可联系平台核验。' }}</text>
      </view>
      <text v-if="error" class="form-error" role="alert">{{ error }}</text>
      <text class="web-login-footer">小咪约妆 · Milow Make-Up</text>
    </template>
  </view>
</template>

<style scoped lang="scss">
.web-login-page { max-width: 560px; margin: 0 auto; padding-bottom: calc(32px + var(--makeup-safe-bottom)); }
.web-login-brand { padding-top: 16px; }
.web-method-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 20px 0 4px; border-bottom: 1px solid var(--makeup-border); }
.web-method-tabs > button { margin: 0; padding: 10px 4px; background: transparent; border-radius: 0; color: var(--makeup-secondary); font-size: 14px; line-height: 1.5; }
.web-method-tabs > button.active { color: var(--makeup-primary); border-bottom: 2px solid var(--makeup-primary); font-weight: 600; }
.web-method-tabs > button[disabled] { opacity: .55; }
.web-client-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.web-client-choice { min-height: 128px !important; margin: 0; padding: 16px; display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--makeup-border); border-radius: 12px; background: var(--makeup-card); color: var(--makeup-text); text-align: left; line-height: 1.5; }
.web-client-choice.selected { border-color: var(--makeup-primary); background: var(--makeup-soft); }
.web-client-choice > view { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.web-client-choice > text:nth-child(2) { font-size: 17px; font-weight: 600; }
.web-client-choice > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.web-phone-input, .web-code-input { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 14px; border: 1px solid var(--makeup-border); border-radius: 8px; background: var(--makeup-card); }
.web-phone-input > text { color: var(--makeup-secondary); font-size: 15px; }
.web-phone-input input, .web-code-input input { flex: 1; width: 0; min-width: 0; height: 52px; font-size: 16px; }
.web-phone-input:focus-within, .web-code-input:focus-within { border-color: var(--makeup-primary); }
.web-send-code { flex: none; min-width: 96px; margin: 0; padding: 6px 0 6px 10px; border-left: 1px solid var(--makeup-border); border-radius: 0; background: transparent; color: var(--makeup-primary); font-size: 13px; line-height: 1.5; }
.web-send-code[disabled] { color: var(--makeup-secondary); opacity: .65; }
.web-login-consent { display: flex; flex-wrap: wrap; align-items: center; margin: 16px 0; color: var(--makeup-secondary); font-size: 13px; }
.web-login-check { display: flex; justify-content: flex-start; align-items: center; margin: 0; padding: 0; background: transparent; }
.web-login-check > view { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--makeup-secondary); border-radius: 4px; }
.web-login-check > view.checked { border-color: var(--makeup-primary); background: var(--makeup-primary); }
.web-login-link { margin: 0; padding: 0 2px; display: flex; align-items: center; background: transparent; color: var(--makeup-primary); font-size: 13px; line-height: 1.5; }
.web-login-help, .web-login-status, .web-login-footer { display: block; margin-top: 12px; color: var(--makeup-secondary); font-size: 13px; line-height: 1.65; }
.web-login-status { color: var(--makeup-primary); }
.web-login-footer { margin-top: 28px; font-size: 12px; text-align: center; }
.web-login-secondary { margin-top: 12px; }
.web-account-actions { display: flex; justify-content: center; gap: 24px; margin-top: 8px; }
.web-account-actions > button { margin: 0; padding: 8px; background: transparent; color: var(--makeup-primary); font-size: 14px; line-height: 1.5; }
.web-phone-change { margin-top: 16px; padding-top: 20px; border-top: 1px solid var(--makeup-border); }
.web-phone-change__title { font-size: 17px; font-weight: 600; }
.web-demo-note, .web-login-note { display: flex; align-items: flex-start; gap: 10px; margin: 20px 0; color: var(--makeup-secondary); font-size: 13px; line-height: 1.65; }
.web-demo-note > text, .web-login-note > text { flex: 1; min-width: 0; }
.web-account { margin-bottom: 24px; padding: 20px; }
.web-account__heading { display: flex; align-items: center; gap: 12px; }
.web-account__heading > view { min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 4px; }
.web-account__heading text:first-child { font-size: 18px; font-weight: 600; }
.web-account__heading text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.web-account__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--makeup-border); font-size: 14px; }
.web-account__row text:last-child { min-width: 0; max-width: 72%; overflow-wrap: anywhere; text-align: right; color: var(--makeup-secondary); }
@media (max-width: 340px) { .web-client-choice { padding: 12px; } .web-client-choice > text:nth-child(2) { font-size: 16px; } .web-phone-input, .web-code-input { padding: 0 10px; gap: 8px; } .web-send-code { min-width: 88px; font-size: 12px; } }
</style>

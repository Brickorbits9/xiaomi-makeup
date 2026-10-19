<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref, watchEffect } from 'vue'
import { UserRole, type ArtistProfileInput, type ServiceItem } from '@makeup-tool/contracts'
import { isGender } from '@makeup-tool/validation'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import { genderLabel } from '@/utils/genderPresentation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaOptions from '@/components/CampusAreaOptions.vue'
import ConsentCheckbox from '@/components/ConsentCheckbox.vue'
import { uploadImages } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'

const store = useMakeupToolStore()
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const saving = ref(false)
const profileNotice = ref<InstanceType<typeof GenderProfileNotice>>()
const uploading = ref(false)
const step = ref<'identity' | 'services' | 'contact'>('identity')
const formError = ref('')
const onSiteOptions = ['待确认', '可上门', '不提供上门']
const consented = ref(Boolean(store.currentPublisher?.contacts.contactConsentAt))
const emptyForm = (): ArtistProfileInput => ({ displayName: '', avatar: '', bio: '', areaIds: [], styles: [], scenes: [], referencePrice: 0, services: [], serviceNotes: '', serviceGenderScope: undefined, contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false } })
const form = reactive<ArtistProfileInput>(emptyForm())
const enabledAreas = computed(() => store.config.areas.filter((area) => area.enabled))
const inactiveSelectedAreas = computed(() => form.areaIds.filter((id) => !enabledAreas.value.some((area) => area.id === id)).map((id) => ({ id, name: store.config.areas.find((area) => area.id === id)?.name || '原资料中的旧地区' })))
const initialized = ref(false)
useAccountDraftReset(() => store.account, () => {
  for (const key of Object.keys(form)) delete (form as unknown as Record<string, unknown>)[key]
  Object.assign(form, emptyForm()); initialized.value = false; consented.value = false; step.value = 'identity'; formError.value = ''; saving.value = false; uploading.value = false
})
watchEffect(() => {
  const profile = store.currentPublisher
  if (!allowed.value || !profile || initialized.value) return
  Object.assign(form, JSON.parse(JSON.stringify(profile)))
  consented.value = Boolean(profile.contacts.contactConsentAt)
  initialized.value = true
})

function removeInactiveArea(id: string) { form.areaIds = form.areaIds.filter((areaId) => areaId !== id); formError.value = '' }
function toggle(list: string[], value: string) { const index = list.indexOf(value); if (index >= 0) list.splice(index, 1); else list.push(value) }
async function chooseAvatar() {
  if (uploading.value) return
  const isCurrent = captureAccountDraftSession(store)
  if (!store.identityVerified) { navigate('/pages/account/phone', { intent: 'artist' }); return }
  try {
    const result = await uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'] })
    if (!isCurrent()) return
    const paths = Array.isArray(result.tempFilePaths) ? result.tempFilePaths : [result.tempFilePaths]
    uploading.value = true
    const uploaded = await uploadImages(paths)
    if (isCurrent()) form.avatar = uploaded[0] || ''
  } catch (error) {
    if (isCurrent() && !String((error as { errMsg?: string })?.errMsg || '').includes('cancel')) uni.showToast({ title: error instanceof Error ? error.message : '头像上传失败，请重试', icon: 'none' })
  } finally { if (isCurrent()) uploading.value = false }
}
function setShowWechat(event: Event) { form.contacts.showWechat = Boolean((event as unknown as { detail: { value: boolean } }).detail.value) }
function setShowPhone(event: Event) { form.contacts.showPhone = Boolean((event as unknown as { detail: { value: boolean } }).detail.value) }
function addService() { form.services.push({ id: `service-${Date.now()}`, name: '', description: '', referencePrice: form.referencePrice || 0, priceUnit: '次' }) }
function setServiceNumber(service: ServiceItem, field: 'durationMinutes' | 'maxPeople', event: unknown) {
  const raw = String((event as { detail: { value: string } }).detail.value).trim()
  service[field] = raw ? Number(raw) : undefined
}
function setInclusions(service: ServiceItem, event: unknown) { service.inclusions = String((event as { detail: { value: string } }).detail.value).split(/[、,，]+/).map((value) => value.trim()).filter(Boolean) }
function setOnSite(service: ServiceItem, event: unknown) { const index = Number((event as { detail: { value: string } }).detail.value); service.supportsOnSite = index === 1 ? true : index === 2 ? false : undefined }
function syncConsent() {
  form.contacts.contactConsentAt = consented.value ? (form.contacts.contactConsentAt || new Date().toISOString()) : undefined
  form.contacts.contactUpdatedAt = new Date().toISOString()
}
async function save(submit: boolean) {
  if (saving.value || uploading.value) return
  if (!store.identityVerified) { navigate('/pages/account/phone', { intent: 'artist' }); return }
  if (!isGender(store.account?.personalProfile?.gender)) { formError.value = '保存化妆师主页前，请先填写本人性别。'; profileNotice.value?.open(); return }
  if (!form.serviceGenderScope) { formError.value = '请选择你的接约范围。'; step.value = 'services'; return }
  if (inactiveSelectedAreas.value.length) { formError.value = '请先移除已停用的旧服务地区，再由你本人确认实际服务的开放校区；系统不会自动更改服务归属。'; step.value = 'identity'; return }
  if (!form.areaIds.length) { formError.value = '请由你本人选择实际可提供服务的已开放校区。'; step.value = 'identity'; return }
  const isCurrent = captureAccountDraftSession(store)
  saving.value = true
  formError.value = ''
  try {
    syncConsent(); await store.saveProfile(JSON.parse(JSON.stringify(form)))
    if (!isCurrent()) return
    if (submit) { await store.submitProfile(); if (!isCurrent()) return; uni.showToast({ title: '已提交审核', icon: 'success' }); navigate('/pages/publisher/editor') }
    else uni.showToast({ title: '草稿已保存', icon: 'success' })
  } catch (error) { if (!isCurrent()) return; formError.value = error instanceof Error ? error.message : '保存失败'; if (/联系|微信|电话|授权/.test(formError.value)) step.value = 'contact'; else if (/服务|定价|费用/.test(formError.value)) step.value = 'services'; else step.value = 'identity'; uni.showToast({ title: formError.value, icon: 'none' }) }
  finally { if (isCurrent()) saving.value = false }
}
</script>

<template>
  <view class="page apply-page">
    <MakeupToolHeader back title="布置化妆师主页" /><PageIntro kicker="ARTIST PROFILE" title="布置你的主页" description="可先存草稿，审核后公开。" icon="user" />
    <EmptyState v-if="!allowed" title="请先进入化妆师端" description="个人主页和联系方式只由本人登录管理。" action="进入化妆师工作台" @action="registeredUiAction(() => { navigate('/pages/workspace/index') })"/><template v-else>
    <GenderProfileNotice ref="profileNotice" purpose="publisher" />
    <view class="segment-tabs segment-tabs--three"><button :class="{ active: step === 'identity' }" @tap="registeredUiAction(() => { step = 'identity' })">展示资料</button><button :class="{ active: step === 'services' }" @tap="registeredUiAction(() => { step = 'services' })">服务与定价</button><button :class="{ active: step === 'contact' }" @tap="registeredUiAction(() => { step = 'contact' })">联络授权</button></view>
    <view v-if="!store.identityVerified" class="binding-alert surface"><view><text>先验证本人账户</text><text>验证后即可保存资料和提交审核。</text></view><button @tap="navigate('/pages/account/phone', { intent: 'artist' })">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view>
    <view v-show="step === 'identity'" class="profile-section"><button class="avatar-field" :disabled="isRegistered() && (uploading)" @tap="registeredUiAction(chooseAvatar, $event)"><CloudImage v-if="form.avatar" :src="form.avatar" mode="aspectFill"/><view v-else class="avatar-field__empty"><XiamiIcon name="plus" :size="24"/></view><view><text>展示头像</text><BrandLoading v-if="uploading" variant="button" label="正在上传头像" /><text v-else>选择头像</text></view></button>
    <text class="field-label">展示名称</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.displayName" class="input" maxlength="30" placeholder="例如：小禾造型" /></RegisteredInputGuard>
    <text class="field-label">个人介绍</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.bio" class="textarea" maxlength="300" placeholder="介绍擅长方向和服务方式，不要填写联系方式" /></RegisteredInputGuard>
    <text class="field-help profile-note">本人性别：{{ genderLabel(store.account?.personalProfile?.gender) }}，来自个人资料；接约范围在“服务与定价”中选择。</text>
    <text class="field-label">服务地区（可多选）</text><text class="field-help area-confirmation">当前开放中山大学（珠海校区）、华南师范大学（广州大学城校区）。请本人确认实际服务范围后选择，原资料地区不会自动更改。</text><CampusAreaOptions :areas="store.config.areas" :selected-ids="form.areaIds" @select="registeredUiAction((id) => { toggle(form.areaIds, id); formError = '' }, $event)" />
    <view v-if="inactiveSelectedAreas.length" class="inactive-areas"><text>原资料仍选中的旧地区，请逐项移除后重新确认：</text><view class="chips"><button v-for="area in inactiveSelectedAreas" :key="area.id" class="chip inactive-area" :aria-label="`${area.name}已停用，点击移除，移除后不能重新选择`" @tap="registeredUiAction(() => { removeInactiveArea(area.id) })">{{ area.name }} · 已停用 · 点击移除 <XiamiIcon name="close" :size="14" /></button></view></view>
    <text class="field-label">擅长风格（可多选）</text><view class="chips"><button v-for="style in store.config.styleTags" :key="style" class="chip" :class="{ 'chip--active': form.styles.includes(style) }" @tap="registeredUiAction(() => { toggle(form.styles, style) })">{{ style }}</button></view>
    <text class="field-label">服务场景（可多选）</text><view class="chips"><button v-for="scene in store.config.sceneTags" :key="scene" class="chip" :class="{ 'chip--active': form.scenes.includes(scene) }" @tap="registeredUiAction(() => { toggle(form.scenes, scene) })">{{ scene }}</button></view>
    <text class="field-help profile-note">微信与手机号用于账户关联；公开主页审核不要求身份证照片或人脸核验。</text></view><view v-show="step === 'services'" class="profile-section"><text id="service-gender-scope-label" class="field-label">接约范围 *</text><view class="scope-options" role="group" aria-labelledby="service-gender-scope-label"><button role="button" :aria-pressed="form.serviceGenderScope === 'same_gender'" :class="{ selected: form.serviceGenderScope === 'same_gender' }" @tap="registeredUiAction(() => { form.serviceGenderScope = 'same_gender'; formError = '' })"><text>仅接同性消费者</text><text>按你在个人资料填写的性别匹配</text></button><button role="button" :aria-pressed="form.serviceGenderScope === 'all'" :class="{ selected: form.serviceGenderScope === 'all' }" @tap="registeredUiAction(() => { form.serviceGenderScope = 'all'; formError = '' })"><text>愿意服务所有消费者</text><text>允许平台向异性消费者推荐你的服务</text></button></view><text class="service-hint">由你主动选择，不设默认选项。平台优先匹配同性；异性只会推荐明确选择“愿意服务所有消费者”的化妆师。</text><text class="field-label">主页参考起价（元）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="form.referencePrice" class="input" type="digit" placeholder="例如 299" /></RegisteredInputGuard>
    <view class="service-heading"><text class="field-label">服务项目</text><button @tap="registeredUiAction(addService, $event)"><XiamiIcon name="plus" :size="16"/>添加服务</button></view>
    <text class="service-hint">名称和费用先填，其他可稍后补充。</text>
    <view v-for="(service, index) in form.services" :key="service.id" class="service surface">
      <view class="service__head"><text>服务 {{ index + 1 }}</text><button :aria-label="`移除服务 ${index + 1}`" @tap="registeredUiAction(() => { form.services.splice(index, 1) })">移除</button></view>
      <text class="field-label">服务名称</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="service.name" aria-label="服务名称" class="input" maxlength="40" placeholder="例如：写真妆造"/></RegisteredInputGuard>
      <text class="field-label">服务说明</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="service.description" aria-label="服务说明" class="input" maxlength="120" placeholder="说明适用场景和服务范围"/></RegisteredInputGuard>
      <view class="service__pair"><view><text class="field-label">参考费用（元）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="service.referencePrice" aria-label="服务参考费用" class="input" type="digit" placeholder="未定价可填 0"/></RegisteredInputGuard></view><view><text class="field-label">计费单位</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="service.priceUnit" aria-label="计费单位" class="input" maxlength="10" placeholder="次 / 人 / 小时"/></RegisteredInputGuard></view></view>
      <view class="service__pair"><view><text class="field-label">预计时长（分钟，可选）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" :value="service.durationMinutes ?? ''" aria-label="预计时长，分钟" class="input" type="number" placeholder="待确认" @input="registeredUiAction(() => { setServiceNumber(service, 'durationMinutes', $event) })"/></RegisteredInputGuard></view><view><text class="field-label">人数上限（可选）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" :value="service.maxPeople ?? ''" aria-label="服务人数上限" class="input" type="number" placeholder="待确认" @input="registeredUiAction(() => { setServiceNumber(service, 'maxPeople', $event) })"/></RegisteredInputGuard></view></view>
      <text class="field-label">费用包含（可选，顿号分隔）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" :value="service.inclusions?.join('、') || ''" aria-label="费用包含项目" class="input" maxlength="200" placeholder="例如：妆面、简单发型；按实际服务填写" @input="registeredUiAction(() => { setInclusions(service, $event) })"/></RegisteredInputGuard>
      <text class="field-label">上门服务（可选）</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="onSiteOptions" :value="service.supportsOnSite === true ? 1 : service.supportsOnSite === false ? 2 : 0" @change="registeredUiAction(() => { setOnSite(service, $event) })"><view class="input picker-value">{{ onSiteOptions[service.supportsOnSite === true ? 1 : service.supportsOnSite === false ? 2 : 0] }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard>
    </view>
    <text class="field-label">服务补充说明</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.serviceNotes" class="textarea" maxlength="300" placeholder="说明价格变化因素、妆前准备和取消约定；档期以平台内已确认预约为准" /></RegisteredInputGuard>

    </view><view v-show="step === 'contact'" class="contact"><text class="contact__title">联系方式公开授权</text><text class="contact__hint">只展示已授权项目，可随时关闭。</text><text class="field-label">微信号</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.contacts.wechatId" class="input" maxlength="30" placeholder="微信号"/></RegisteredInputGuard><view class="switch-row"><text>公开微信号</text><RegisteredInputGuard kind="switch"><switch :disabled="!isRegistered()" :checked="form.contacts.showWechat" color="#AA566F" @change="registeredUiAction(setShowWechat, $event)"/></RegisteredInputGuard></view><text class="field-label">电话号码</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.contacts.phone" class="input" type="number" maxlength="11" placeholder="手机号"/></RegisteredInputGuard><view class="switch-row"><text>公开电话号码</text><RegisteredInputGuard kind="switch"><switch :disabled="!isRegistered()" :checked="form.contacts.showPhone" color="#AA566F" @change="registeredUiAction(setShowPhone, $event)"/></RegisteredInputGuard></view><ConsentCheckbox :registration-required="true" v-model="consented" class="consent">我确认上述联系方式属于本人，并授权小咪约妆在公开资料中展示我已开启的项目。</ConsentCheckbox></view>
    <view class="profile-progress"><text>{{ form.displayName || '展示名称待填' }}</text><text>{{ form.services.length }} 个服务 · {{ (form.contacts.showWechat ? 1 : 0) + (form.contacts.showPhone ? 1 : 0) }} 项公开联络</text></view><text v-if="formError" class="form-error">{{ formError }}</text><view class="actions"><MakeupToolButton variant="secondary" :loading="saving" loading-label="正在保存化妆师资料" :disabled="isRegistered() && (uploading)" @tap="registeredUiAction(() => { save(false) })">保存草稿</MakeupToolButton><MakeupToolButton :loading="saving" loading-label="正在保存化妆师资料" :disabled="isRegistered() && (uploading)" @tap="registeredUiAction(() => { save(true) })">提交审核</MakeupToolButton></view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.apply-page { padding-bottom: calc(80rpx + var(--makeup-safe-bottom)); }
.intro { margin-top: 20rpx; padding: 26rpx; background: var(--makeup-sky-soft); }
.intro text { display: block; }
.intro text:first-child { font-size: 15px; font-weight: 750; }
.intro text:last-child { margin-top: 8rpx; color: var(--makeup-secondary); font-size: 12px; }
.avatar-field { width: 100%; min-height: 156rpx; margin: 26rpx 0 0; padding: 20rpx; border: 2rpx solid var(--makeup-border); border-radius: 28rpx; display: flex; align-items: center; gap: 20rpx; background: var(--makeup-card); color: var(--makeup-text); text-align: left; }
.avatar-field image, .avatar-field__empty { width: 112rpx; height: 112rpx; flex: none; border-radius: 24rpx; background: var(--makeup-sky-soft); }
.avatar-field__empty { display: flex; align-items: center; justify-content: center; color: var(--makeup-coral); font-size: 26px; }
.avatar-field view:last-child { display: flex; flex-direction: column; }
.avatar-field view:last-child text:first-child { font-size: 15px; font-weight: 700; }
.avatar-field view:last-child text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.service-heading { display: flex; align-items: flex-end; justify-content: space-between; }
.service-heading button { min-height: 76rpx; margin: 0; padding: 0; background: transparent; color: var(--makeup-text); font-size: 13px; }
.service { margin-bottom: 16rpx; padding: 18rpx; }
.service-hint { display: block; margin: 8rpx 0 18rpx; color: var(--makeup-secondary); font-size: 12px; }
.service .field-label { margin-top: 18rpx; font-size: 12px; }
.service .input { padding: 20rpx; font-size: 13px; }
.service__head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; font-size: 13px; font-weight: 700; }
.service__head button { min-height: 76rpx; margin: 0; padding: 14rpx 20rpx; border-radius: 18rpx; background: var(--makeup-soft); color: var(--makeup-error); font-size: 12px; font-weight: 400; }
.service__pair { display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; }
.service__pair > view { min-width: 0; }
.contact { margin-top: 36rpx; padding: 26rpx; }
.contact__title, .contact__hint { display: block; }
.contact__title { font-size: 16px; font-weight: 750; }
.contact__hint { margin-top: 8rpx; color: var(--makeup-secondary); font-size: 12px; }
.switch-row { min-height: 88rpx; display: flex; align-items: center; justify-content: space-between; }
.consent { margin-top: 20rpx; padding: 20rpx; border-radius: 20rpx; display: flex; align-items: flex-start; gap: 12rpx; background: var(--makeup-sky-soft); color: var(--makeup-secondary); font-size: 12px; }
.actions { margin-top: 30rpx; display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; }

.intro { margin: 22rpx 0; padding: 0; background: transparent; }
.intro text:first-child { font-size: 18px; }
.intro text:last-child { font-size: 15px; }
.profile-section { padding-bottom: 14rpx; }
.avatar-field { margin-top: 0; min-height: 152rpx; border-radius: 12rpx; background: var(--makeup-card); }
.avatar-field image, .avatar-field__empty { border-radius: 8rpx; }
.avatar-field view:last-child text:last-child { font-size: 13px; }
.service { padding: 24rpx; margin: 20rpx 0; border-radius: 12rpx; }
.service .field-label { font-size: 15px; }
.service .input { font-size: 15px; border-radius: 12rpx; }
.service__head { font-size: 15px; }
.service__head button { min-height: 88rpx; font-size: 13px; background: transparent; }
.service-hint, .contact__hint, .profile-note { font-size: 15px; }
.contact { margin-top: 0; padding: 0; }
.contact__title { font-size: 17px; }
.consent { margin-top: 22rpx; padding: 0; background: transparent; border-radius: 0; font-size: 15px; }
.area-confirmation { display: block; margin-bottom: 14rpx; font-size: 13px; line-height: 1.6; }
.inactive-areas { margin-top: 18rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.inactive-areas > text { display: block; margin-bottom: 12rpx; }
.inactive-area { display: inline-flex; align-items: center; gap: 8rpx; min-height: 44px; white-space: normal; text-align: left; color: var(--makeup-error); }
.scope-options { display: flex; flex-direction: column; gap: 16rpx; }
.scope-options > button { width: 100%; min-height: 44px; display: flex; flex-direction: column; gap: 6rpx; margin: 0; padding: 22rpx; border: 1rpx solid var(--makeup-border); border-radius: 12rpx; background: var(--makeup-card); color: var(--makeup-text); text-align: left; line-height: 1.5; }
.scope-options > button > text:first-child { font-size: 15px; font-weight: 650; }
.scope-options > button > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.scope-options > button.selected { border-color: var(--makeup-primary); background: var(--makeup-soft); }
.scope-options > button.selected > text:first-child { color: var(--makeup-primary); }
.profile-progress { margin-top: 30rpx; padding-top: 24rpx; border-top: 1rpx solid var(--makeup-border); display: flex; flex-wrap: wrap; gap: 10rpx 20rpx; color: var(--makeup-secondary); font-size: 13px; }
.actions { margin-top: 20rpx; }

.service-heading button { display: flex; align-items: center; gap: 6px; min-height: 44px; }
.picker-value { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.service__pair { align-items: end; }
</style>

<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import PageIntro from '@/components/PageIntro.vue'
import GenderProfileNotice from '@/components/GenderProfileNotice.vue'
import { serviceGenderScopeLabel } from '@/utils/genderPresentation'
import { reactive, ref } from 'vue'
import { ReviewStatus, UserRole, type Work, type WorkInput } from '@makeup-tool/contracts'
import { validateWork } from '@makeup-tool/validation'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import CampusAreaPicker from '@/components/CampusAreaPicker.vue'
import ConsentCheckbox from '@/components/ConsentCheckbox.vue'
import { uploadImages } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'

const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const editing = ref(false)
const saving = ref(false)
const workActionId = ref('')
const uploading = ref(false)
const form = reactive<WorkInput>({ image: '', title: '', description: '', tags: [], style: '', scene: '', areaId: store.activeAreaId, referencePrice: 0, rightsConfirmed: false })
const tagText = ref('')
useAccountDraftReset(() => store.account, () => {
  delete form.id; Object.assign(form, { image: '', title: '', description: '', tags: [], style: '', scene: '', areaId: store.activeAreaId, referencePrice: 0, rightsConfirmed: false }); tagText.value = ''; editing.value = false; saving.value = false; uploading.value = false
})
const statusText = { [ReviewStatus.DRAFT]: '草稿', [ReviewStatus.PENDING]: '审核中', [ReviewStatus.APPROVED]: '已公开', [ReviewStatus.REJECTED]: '已驳回', [ReviewStatus.HIDDEN]: '已隐藏', [ReviewStatus.DISABLED]: '已停用' }

function openEditor(work?: Work) {
  const next: WorkInput = work ? { id: work.id, image: work.image, title: work.title, description: work.description, tags: [...work.tags], style: work.style, scene: work.scene, areaId: work.areaId, referencePrice: work.referencePrice, rightsConfirmed: work.rightsConfirmed } : { image: '', title: '', description: '', tags: [], style: '', scene: '', areaId: store.activeAreaId, referencePrice: 0, rightsConfirmed: false }
  delete form.id; Object.assign(form, next); tagText.value = next.tags.join('、'); editing.value = true
}
async function chooseImage() {
  if (uploading.value) return
  const isCurrent = captureAccountDraftSession(store)
  if (!store.identityVerified) { navigate('/pages/account/phone', { intent: 'artist' }); return }
  try {
    const chosen = await uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'] })
    if (!isCurrent()) return
    const paths = Array.isArray(chosen.tempFilePaths) ? chosen.tempFilePaths : [chosen.tempFilePaths]
    uploading.value = true
    const uploaded = await uploadImages(paths)
    if (isCurrent()) form.image = uploaded[0] || ''
  } catch (error) {
    if (isCurrent() && !String((error as { errMsg?: string })?.errMsg || '').includes('cancel')) uni.showToast({ title: error instanceof Error ? error.message : '作品图片上传失败，请重试', icon: 'none' })
  } finally { if (isCurrent()) uploading.value = false }
}
async function save(submit: boolean) {
  if (saving.value || uploading.value) return
  if (!store.identityVerified) { navigate('/pages/account/phone', { intent: 'artist' }); return }
  const isCurrent = captureAccountDraftSession(store)
  saving.value = true
  try {
    form.tags = tagText.value.split(/[、,，\s]+/).filter(Boolean).slice(0, 8)
    if (submit) { const errors = validateWork(form); if (errors.length) throw new Error(errors[0]) }
    const saved = await store.saveWork(JSON.parse(JSON.stringify(form)))
    if (!isCurrent()) return
    form.id = saved.id
    if (submit) await store.submitWork(saved.id)
    if (!isCurrent()) return
    editing.value = false; uni.showToast({ title: submit ? '已提交审核' : '草稿已保存', icon: 'success' })
  } catch (error) { if (!isCurrent()) return; uni.showToast({ title: error instanceof Error ? error.message : '保存失败', icon: 'none' }) }
  finally { if (isCurrent()) saving.value = false }
}
function closeEditor() { if (!saving.value && !uploading.value) editing.value = false }
function goToAccount() { if (store.signedIn && store.sessionRole === UserRole.PUBLISHER) navigate('/pages/publisher/apply'); else navigate('/pages/workspace/index') }
async function remove(id: string) {
  await confirmAction(
    () => uni.showModal({ title: '删除作品', content: '删除后将从当前发布者工作区移除。', confirmColor: '#AA566F' }),
    async (result, isCurrent) => {
      if (!result.confirm) return
      workActionId.value = id
      try {
        await store.deleteWork(id)
        if (isCurrent()) uni.showToast({ title: '已删除', icon: 'success' })
      } finally { workActionId.value = '' }
    },
    (error) => uni.showToast({ title: error instanceof Error ? error.message : '删除失败', icon: 'none' }),
  )
}
async function submitExisting(id: string) {
  await confirmAction(
    () => Promise.resolve(),
    async (_result, isCurrent) => {
      workActionId.value = id
      try {
        await store.submitWork(id)
        if (isCurrent()) uni.showToast({ title: '已提交审核', icon: 'success' })
      } finally { workActionId.value = '' }
    },
    (error) => uni.showToast({ title: error instanceof Error ? error.message : '提交失败', icon: 'none' }),
  )
}
</script>

<template>
  <view class="page editor-page">
    <MakeupToolHeader back title="作品管理" /><PageIntro kicker="YOUR PORTFOLIO" title="作品管理" icon="image" />
    <template v-if="store.signedIn && store.sessionRole === UserRole.PUBLISHER && store.currentPublisher">
    <view v-if="!store.identityVerified" class="binding-alert surface"><view><text>验证本人账户后发布与管理作品</text><text>使用已验证的本人账户。</text></view><button @tap="navigate('/pages/account/phone', { intent: 'artist' })">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view>
    <view v-if="store.currentPublisher" class="profile-strip surface"><CloudImage :src="store.currentPublisher.avatar" mode="aspectFill"/><view><text>{{ store.currentPublisher.displayName }}</text><text>资料状态：{{ statusText[store.currentPublisher.status] }}</text></view><button @tap="registeredUiAction(() => { navigate('/pages/publisher/apply') })">编辑资料</button></view>
    <GenderProfileNotice purpose="publisher" />
    <view v-if="store.currentPublisher" class="rights">接约范围：{{ serviceGenderScopeLabel(store.currentPublisher) }}<text v-if="!store.currentPublisher.serviceGenderScope"> · 请在“编辑资料”中主动选择后再接约。</text></view>
    <view class="rights">主页审核通过后可公开，发布前确认展示权。</view>
    <view class="section-heading"><text class="section-heading__title">我的作品</text><button class="section-heading__more" @tap="registeredUiAction(() => { openEditor() })"><XiamiIcon name="plus" :size="16"/>新建作品</button></view>
    <view v-if="store.publisherWorks.length" class="work-list"><view v-for="work in store.publisherWorks" :key="work.id" class="work-row surface"><CloudImage :src="work.image" mode="aspectFill"/><view class="work-row__body"><view><text>{{ work.title || '未命名草稿' }}</text><text class="status" :class="`status--${work.status.toLowerCase()}`">{{ statusText[work.status] }}</text></view><text>{{ work.style || '风格待选' }} · {{ store.areaName(work.areaId) }} · {{ work.referencePrice > 0 ? `参考 ¥${work.referencePrice}` : '费用待确认' }}</text><text v-if="work.rejectReason" class="reject">{{ work.rejectReason }}</text><BrandLoading v-if="workActionId === work.id" variant="inline" label="正在处理作品" /><view class="work-row__actions"><button :disabled="isRegistered() && Boolean(workActionId)" :aria-busy="workActionId === work.id" @tap="registeredUiAction(() => { openEditor(work) })">编辑</button><button v-if="[ReviewStatus.DRAFT, ReviewStatus.REJECTED].includes(work.status)" :disabled="isRegistered() && Boolean(workActionId)" :aria-busy="workActionId === work.id" @tap="registeredUiAction(() => { submitExisting(work.id) })">提交</button><button :disabled="isRegistered() && Boolean(workActionId)" :aria-busy="workActionId === work.id" @tap="registeredUiAction(() => { remove(work.id) })">删除</button></view></view></view></view>
    <EmptyState v-else title="还没有作品" description="添加第一张作品，并确认图片展示权。" action="新建作品" @action="registeredUiAction(() => { openEditor() })" />

    <view v-if="editing" class="sheet-mask" @tap="registeredUiAction(closeEditor, $event)"><view class="sheet" @tap.stop><view class="sheet__head"><text>{{ form.id ? '编辑作品' : '新建作品' }}</text><button aria-label="关闭作品编辑" :disabled="isRegistered() && (saving || uploading)" @tap="registeredUiAction(closeEditor, $event)"><XiamiIcon name="close" :size="22"/></button></view><button class="image-field" :disabled="isRegistered() && (uploading || saving)" @tap="registeredUiAction(chooseImage, $event)"><CloudImage v-if="form.image && !uploading" :src="form.image" mode="aspectFill"/><view v-else class="image-field__empty"><XiamiIcon v-if="!uploading" name="image" :size="30"/><BrandLoading v-if="uploading" variant="button" label="正在上传作品" /><text v-else>选择作品图片</text></view></button><text class="field-label">标题</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.title" class="input" maxlength="40" placeholder="作品标题"/></RegisteredInputGuard><text class="field-label">说明</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.description" class="textarea" maxlength="300" placeholder="妆面特点和适用场景（提交时需 5—300 字）"/></RegisteredInputGuard><text class="field-label">风格</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="store.config.styleTags" @change="registeredUiAction(() => { form.style = store.config.styleTags[Number($event.detail.value)] || '' })"><view class="input picker-value">{{ form.style || '请选择风格' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard><text class="field-label">场景</text><RegisteredInputGuard kind="picker"><picker :disabled="!isRegistered()" :range="store.config.sceneTags" @change="registeredUiAction(() => { form.scene = store.config.sceneTags[Number($event.detail.value)] || '' })"><view class="input picker-value">{{ form.scene || '请选择场景' }}<XiamiIcon name="chevron-down" :size="16"/></view></picker></RegisteredInputGuard><text class="field-label">地区</text><CampusAreaPicker :areas="store.config.areas" :model-value="form.areaId" :disabled="saving || uploading" @select="registeredUiAction((id) => { form.areaId = id }, $event)" /><text class="field-label">参考价格（元）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model.number="form.referencePrice" class="input" type="digit"/></RegisteredInputGuard><text class="field-label">标签（顿号分隔）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="tagText" class="input" placeholder="清透、自然、毕业照"/></RegisteredInputGuard><ConsentCheckbox :registration-required="true" v-model="form.rightsConfirmed" class="rights-check">我确认拥有图片使用权，或已获得被拍摄者授权。</ConsentCheckbox><view class="sheet__actions"><MakeupToolButton variant="secondary" :loading="saving" loading-label="正在保存作品" :disabled="isRegistered() && (uploading)" @tap="registeredUiAction(() => { save(false) })">保存草稿</MakeupToolButton><MakeupToolButton :loading="saving" loading-label="正在保存作品" :disabled="isRegistered() && (uploading)" @tap="registeredUiAction(() => { save(true) })">保存并提交</MakeupToolButton></view></view></view>
    </template>
    <EmptyState v-else title="先完善化妆师资料" description="登录本人账户后管理作品。" action="前往化妆师端" @action="registeredUiAction(goToAccount, $event)" />
  </view>
</template>

<style scoped lang="scss">
.editor-page { padding-bottom: calc(70rpx + var(--makeup-safe-bottom)); }
.profile-strip { margin-top: 20rpx; padding: 20rpx; display: flex; align-items: center; gap: 18rpx; }
.profile-strip image { width: 90rpx; height: 90rpx; border-radius: 22rpx; }
.profile-strip view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.profile-strip view text:first-child { font-size: 15px; font-weight: 750; }
.profile-strip view text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.profile-strip button { min-height: 76rpx; margin: 0; padding: 0 20rpx; border-radius: 20rpx; background: var(--makeup-sky-soft); color: var(--makeup-text); font-size: 12px; }
.rights { margin-top: 20rpx; }
.work-list { display: flex; flex-direction: column; gap: 16rpx; }
.work-row { padding: 18rpx; display: flex; gap: 18rpx; }
.work-row > image { width: 168rpx; height: 210rpx; flex: none; border-radius: 24rpx; }
.work-row__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.work-row__body > view:first-child { display: flex; align-items: center; gap: 10rpx; }
.work-row__body > view:first-child > text:first-child { max-width: 230rpx; overflow: hidden; font-size: 13px; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.work-row__body > text { color: var(--makeup-secondary); font-size: 12px; }
.work-row__body > .reject { color: var(--makeup-error); }
.work-row__actions { margin-top: auto; display: flex; gap: 8rpx; }
.work-row__actions button { min-height: 68rpx; margin: 0; padding: 0 16rpx; border-radius: 18rpx; background: var(--makeup-sky-soft); color: var(--makeup-text); font-size: 12px; }
.sheet-mask { position: fixed; z-index: 80; inset: 0; display: flex; align-items: flex-end; background: rgba(75, 55, 53, .28); }
.sheet { width: 100%; max-height: 92vh; padding: 28rpx 32rpx calc(34rpx + var(--makeup-safe-bottom)); overflow-y: auto; border-radius: 36rpx 36rpx 0 0; background: var(--makeup-bg); }
.sheet__head { display: flex; align-items: center; justify-content: space-between; }
.sheet__head text { font-size: 17px; font-weight: 800; }
.sheet__head button { width: 88rpx; min-height: 88rpx; margin: 0; background: transparent; color: var(--makeup-secondary); font-size: 23px; }
.image-field { width: 100%; height: 360rpx; margin: 10rpx 0; padding: 0; overflow: hidden; border: 2rpx dashed var(--makeup-coral); border-radius: 28rpx; display: flex; align-items: center; justify-content: center; background: var(--makeup-sky-soft); color: var(--makeup-secondary); }
.image-field image { width: 100%; height: 100%; }
.picker-value { display: flex; align-items: center; justify-content: space-between; }
.rights-check { margin-top: 24rpx; padding: 20rpx; border-radius: 20rpx; display: flex; align-items: flex-start; gap: 12rpx; background: var(--makeup-sky-soft); color: var(--makeup-secondary); font-size: 12px; }
.sheet__actions { margin-top: 24rpx; display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; }

.profile-strip { padding: 20rpx 0; border: 0; background: transparent; border-bottom: 1rpx solid var(--makeup-border); border-radius: 0; }
.profile-strip image { border-radius: 8rpx; }
.profile-strip view text:last-child { font-size: 13px; }
.profile-strip button { min-height: 88rpx; padding: 0 14rpx; border-radius: 10rpx; background: transparent; color: var(--makeup-primary); font-size: 13px; }
.rights { margin: 18rpx 0; color: var(--makeup-secondary); font-size: 15px; }
.work-row { padding: 22rpx 0; border: 0; border-radius: 0; border-bottom: 1rpx solid var(--makeup-border); background: transparent; }
.work-row > image { width: 160rpx; height: 200rpx; border-radius: 8rpx; }
.work-row__body > view:first-child { flex-wrap: wrap; align-items: flex-start; }
.work-row__body > view:first-child > text:first-child { max-width: 100%; white-space: normal; font-size: 15px; }
.work-row__body > text { font-size: 13px; }
.work-row__actions { flex-wrap: wrap; gap: 8rpx; }
.work-row__actions button { min-height: 88rpx; font-size: 13px; border-radius: 10rpx; padding: 0 14rpx; }
.work-row__actions button:last-child { background: transparent; color: var(--makeup-secondary); }
.sheet { border-radius: 20rpx 20rpx 0 0; }
.image-field { height: 340rpx; border: 1rpx dashed var(--makeup-border); border-radius: 12rpx; background: var(--makeup-card); }
.image-field__empty { display: flex; flex-direction: column; align-items: center; gap: 18rpx; font-size: 15px; }
.rights-check { padding: 0; background: transparent; font-size: 15px; }

</style>

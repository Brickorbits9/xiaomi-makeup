<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import MakeupToolButton from './MakeupToolButton.vue'
import XiamiIcon from './XiamiIcon.vue'
import PersonalProfileAvatarPicker from './PersonalProfileAvatarPicker.vue'
import { activatePersonalProfileButton, choosePersonalAvatar, personalAvatarDisplayPath, personalAvatarError } from './personalProfileAvatar'
import { runtimeConfig } from '@/services/api'
import type { Gender } from '@makeup-tool/contracts'
import { isGender } from '@makeup-tool/validation'
import { useMakeupToolStore } from '@/stores/makeupTool'

const props = defineProps<{ profile: { nickname: string; avatar: string; bio: string; gender?: Gender } }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const store = useMakeupToolStore()
const form = reactive({ ...props.profile })
const saving = ref(false)
const uploading = ref(false)
const error = ref('')
const nicknameFocused = ref(false)
const sessionGeneration = store.getSessionGeneration()
let requestGeneration = 0
let active = true
const nicknameCount = computed(() => Array.from(form.nickname.trim()).length)
const bioCount = computed(() => Array.from(form.bio.trim()).length)
function isCurrent(request: number) { return active && request === requestGeneration && store.isSessionCurrent(sessionGeneration) }
function close() { if (!saving.value) emit('close') }
function pickAvatar(value: string) { form.avatar = value; error.value = '' }
async function upload() {
  if (uploading.value || saving.value) return
  const request = ++requestGeneration
  uploading.value = true; error.value = ''
  try {
    const avatar = await choosePersonalAvatar(() => isCurrent(request))
    if (avatar && isCurrent(request)) form.avatar = avatar
  } catch (cause) { if (isCurrent(request)) error.value = personalAvatarError(cause) }
  finally { if (isCurrent(request)) uploading.value = false }
}
async function save() {
  if (saving.value || uploading.value) return
  if (nicknameCount.value < 2 || nicknameCount.value > 20) { error.value = '昵称需要 2–20 个字，请调整后保存。'; nicknameFocused.value = true; return }
  if (!isGender(form.gender)) { error.value = '请选择本人性别后保存。'; return }
  if (bioCount.value > 80) { error.value = '简介最多 80 个字，请精简后保存。'; return }
  if (!store.isSessionCurrent(sessionGeneration)) { emit('close'); return }
  const request = ++requestGeneration
  saving.value = true; error.value = ''
  try {
    await store.savePersonalProfile({ nickname: form.nickname.trim(), avatar: form.avatar, bio: form.bio.trim(), gender: form.gender })
    if (isCurrent(request)) emit('saved')
  } catch (cause) { if (isCurrent(request)) error.value = cause instanceof Error ? cause.message : '资料暂时没有保存成功，请重试。' }
  finally { if (isCurrent(request)) saving.value = false }
}

// #ifdef H5
let opener: HTMLElement | null = null
let priorBodyOverflow = ''
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); close(); return }
  if (['Enter', ' '].includes(event.key)) {
    if (event.target instanceof HTMLElement && event.target.closest('.personal-profile-sheet')) activatePersonalProfileButton(event)
    return
  }
  if (event.key !== 'Tab') return
  const sheet = document.querySelector('.personal-profile-sheet')
  const items = Array.from(sheet?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]') || []).filter((item) => item.getClientRects().length)
  const first = items[0], last = items[items.length - 1]
  if (!first || !last) { event.preventDefault(); (sheet as HTMLElement | null)?.focus(); return }
  if (event.shiftKey && (document.activeElement === first || !sheet?.contains(document.activeElement))) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && (document.activeElement === last || !sheet?.contains(document.activeElement))) { event.preventDefault(); first.focus() }
}
// #endif
onMounted(async () => {
  // #ifdef H5
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  priorBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', onKeydown)
  // #endif
  await nextTick(); nicknameFocused.value = true
})
onBeforeUnmount(() => {
  active = false; requestGeneration++
  // #ifdef H5
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = priorBodyOverflow
  if (opener?.isConnected) void nextTick(() => opener?.focus())
  // #endif
})
</script>

<template>
  <view class="profile-sheet-mask" @tap="close">
    <view class="personal-profile-sheet" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="profile-editor-title" :aria-busy="saving || uploading" @tap.stop>
      <view class="profile-sheet-head"><view><text id="profile-editor-title" class="profile-sheet-title">编辑个人资料</text><text class="profile-sheet-subtitle">让这里有一点你的样子</text></view><button class="profile-sheet-close" role="button" :tabindex="saving ? -1 : 0" :disabled="saving" aria-label="关闭资料编辑" @tap="close"><XiamiIcon name="close" tone="muted" :size="22" /></button></view>
      <view class="avatar-preview"><CloudImage :src="personalAvatarDisplayPath(form.avatar || '/static/avatars/cloud.svg')" mode="aspectFill" /><view><text>我的头像</text><text>{{ runtimeConfig.isDemo ? '演示头像保存在当前设备' : '个人头像用于账号展示' }}</text></view></view>
      <PersonalProfileAvatarPicker :model-value="form.avatar" :disabled="saving || uploading" :uploading="uploading" @update:model-value="pickAvatar" @upload="upload" />
      <view class="field-title"><label for="personal-nickname">昵称</label><text :class="{ 'count-error': nicknameCount > 20 }">{{ nicknameCount }}/20</text></view>
      <input id="personal-nickname" v-model="form.nickname" class="input" :maxlength="-1" :focus="nicknameFocused" :disabled="saving" aria-label="昵称，2至20个字" placeholder="给自己起一个喜欢的昵称" @blur="nicknameFocused = false" />
      <view class="field-title"><text id="personal-gender-label">性别 <text class="required">必填</text></text></view>
      <view class="gender-options" role="group" aria-labelledby="personal-gender-label"><button role="button" :aria-pressed="form.gender === 'female'" :class="{ selected: form.gender === 'female' }" :disabled="saving" @tap="form.gender = 'female'; error = ''">女</button><button role="button" :aria-pressed="form.gender === 'male'" :class="{ selected: form.gender === 'male' }" :disabled="saving" @tap="form.gender = 'male'; error = ''">男</button></view>
      <text class="gender-note">由你本人填写，用于同性优先匹配与接约范围校验；不会根据头像或昵称推断。化妆师主页会展示与服务范围相关的信息。</text>
      <view class="field-title"><label for="personal-bio">简介 <text class="optional">选填</text></label><text :class="{ 'count-error': bioCount > 80 }">{{ bioCount }}/80</text></view>
      <textarea id="personal-bio" v-model="form.bio" class="textarea" :maxlength="-1" :disabled="saving" aria-label="个人简介，最多80个字" placeholder="分享喜欢的风格，或写一句今天的心情" />
      <text class="editor-note">这里是你的账号资料。化妆师服务主页在工作区单独编辑。</text>
      <text v-if="error" class="form-error" role="alert">{{ error }}</text>
      <view class="profile-sheet-actions"><MakeupToolButton class="profile-action" role="button" :tabindex="saving ? -1 : 0" variant="text" :disabled="saving" @tap="close">取消</MakeupToolButton><MakeupToolButton class="profile-action" role="button" :tabindex="saving || uploading ? -1 : 0" :loading="saving" loading-label="正在保存个人资料" :disabled="uploading" @tap="save">保存资料</MakeupToolButton></view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.profile-sheet-mask { position: fixed; z-index: 90; inset: 0; bottom: var(--window-bottom, 0px); display: flex; align-items: flex-end; justify-content: center; background: rgba(48, 42, 45, .28); }
.personal-profile-sheet { width: 100%; max-width: 600px; max-height: min(92vh, calc(100vh - var(--window-bottom, 0px))); padding: 28rpx 32rpx calc(28rpx + var(--makeup-safe-bottom)); overflow-y: auto; overscroll-behavior: contain; border: 2rpx solid var(--makeup-border); border-radius: 32rpx 32rpx 0 0; background: var(--makeup-bg); }
.profile-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.profile-sheet-head > view { display: flex; flex-direction: column; }
.profile-sheet-title { font-size: 18px; font-weight: 750; }
.profile-sheet-subtitle { margin-top: 4rpx; color: var(--makeup-secondary); font-size: 13px; }
.profile-sheet-close { width: 44px; min-height: 44px; margin: 0; padding: 0; flex: none; display: flex; align-items: center; justify-content: center; background: transparent; color: var(--makeup-secondary); font-size: 21px; line-height: 1; }
.avatar-preview { display: flex; align-items: center; gap: 20rpx; margin: 24rpx 0 16rpx; }
.avatar-preview image { width: 112rpx; height: 112rpx; flex: none; border: 4rpx solid var(--makeup-card); border-radius: 50%; background: var(--makeup-sky-soft); }
.avatar-preview > view { display: flex; flex-direction: column; gap: 4rpx; }
.avatar-preview > view > text:first-child { font-size: 14px; font-weight: 700; }
.avatar-preview > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.field-title { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 24rpx 0 10rpx; font-size: 14px; font-weight: 700; }
.field-title > text { color: var(--makeup-secondary); font-size: 13px; font-weight: 400; }
.optional { margin-left: 8rpx; color: var(--makeup-secondary); font-size: 13px; font-weight: 400; }
.field-title > .count-error { color: var(--makeup-error); }
.input { min-height: 44px; }
.textarea { min-height: 140rpx; height: 140rpx; }
.required { margin-left: 8rpx; color: var(--makeup-primary); font-size: 12px; font-weight: 400; }
.gender-options { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; }
.gender-options > button { min-height: 44px; margin: 0; padding: 16rpx; border: 1rpx solid var(--makeup-border); border-radius: 12rpx; background: var(--makeup-card); color: var(--makeup-text); font-size: 15px; }
.gender-options > button.selected { border-color: var(--makeup-primary); color: var(--makeup-primary); background: var(--makeup-soft); font-weight: 700; }
.gender-note { display: block; margin-top: 12rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.editor-note { display: block; margin-top: 18rpx; color: var(--makeup-secondary); font-size: 13px; }
.profile-sheet-actions { display: grid; grid-template-columns: 1fr 2fr; gap: 16rpx; margin-top: 24rpx; }
.profile-action { min-height: 44px; }
@media (min-width: 768px) { .profile-sheet-mask { align-items: center; padding: 24px; } .personal-profile-sheet { padding: 24px; border-radius: 24px; } }
@media (prefers-reduced-motion: reduce) { .profile-sheet-mask { scroll-behavior: auto; } }
</style>

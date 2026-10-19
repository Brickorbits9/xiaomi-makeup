<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import { personalAvatarDisplayPath, personalProfileAvatars } from './personalProfileAvatar'

defineProps<{ modelValue: string; disabled?: boolean; uploading?: boolean }>()
defineEmits<{ 'update:modelValue': [value: string]; upload: [] }>()
</script>

<template>
  <view class="avatar-options" role="group" aria-label="选择个人头像">
    <button v-for="avatar in personalProfileAvatars" :key="avatar.path" class="avatar-option" role="button" :tabindex="disabled ? -1 : 0" :class="{ 'avatar-option--selected': modelValue === avatar.path }" :aria-pressed="modelValue === avatar.path" :aria-label="`${avatar.name}头像${modelValue === avatar.path ? '，已选择' : ''}`" :disabled="disabled" @tap="$emit('update:modelValue', avatar.path)">
      <CloudImage :src="personalAvatarDisplayPath(avatar.path)" mode="aspectFill" /><text>{{ avatar.name }}</text><text v-if="modelValue === avatar.path" class="avatar-option__check">✓</text>
    </button>
  </view>
  <button class="upload-avatar" role="button" :aria-busy="uploading" :tabindex="disabled ? -1 : 0" :disabled="disabled" @tap="$emit('upload')"><BrandLoading v-if="uploading" variant="button" label="正在处理头像" /><text v-else>从相册或相机选择自己的头像</text></button>
</template>

<style scoped lang="scss">
.avatar-options { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12rpx; }
.avatar-option { position: relative; min-height: 44px; margin: 0; padding: 12rpx 4rpx; border: 2rpx solid transparent; border-radius: 20rpx; display: flex; flex-direction: column; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; line-height: 1.4; }
.avatar-option image { width: 86rpx; height: 86rpx; border-radius: 50%; }
.avatar-option--selected { border-color: var(--makeup-sage-deep); background: var(--makeup-soft); color: var(--makeup-sage-deep); font-weight: 700; }
.avatar-option__check { position: absolute; top: 4rpx; right: 4rpx; width: 30rpx; height: 30rpx; border-radius: 50%; background: var(--makeup-sage-deep); color: var(--makeup-card); font-size: 13px; line-height: 30rpx; }
.upload-avatar { width: 100%; min-height: 44px; margin: 14rpx 0 0; padding: 18rpx 12rpx; border: 2rpx solid var(--makeup-border); border-radius: 18rpx; background: var(--makeup-card); color: var(--makeup-sage-deep); font-size: 14px; line-height: 1.4; }
button[disabled] { opacity: .5; }
.upload-avatar[aria-busy="true"] { opacity: 1; display: flex; justify-content: center; }
</style>

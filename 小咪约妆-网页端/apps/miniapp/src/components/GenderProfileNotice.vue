<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { isGender } from '@makeup-tool/validation'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import PersonalProfileEditor from '@/components/PersonalProfileEditor.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'

const props = withDefaults(defineProps<{ purpose?: 'match' | 'booking' | 'publisher' }>(), { purpose: 'booking' })
const emit = defineEmits<{ saved: [] }>()
const store = useMakeupToolStore()
const editing = ref(false)
const missing = computed(() => store.registered && !isGender(store.account?.personalProfile?.gender))
const profile = computed(() => ({ nickname: store.account?.personalProfile?.nickname || '小咪新朋友', avatar: store.account?.personalProfile?.avatar || '/static/avatars/cloud.svg', bio: store.account?.personalProfile?.bio || '', gender: store.account?.personalProfile?.gender }))
const description = computed(() => props.purpose === 'match' ? '你仍可浏览方案。填写本人性别后，匹配会优先展示同性化妆师。' : props.purpose === 'publisher' ? '浏览与已有记录不受影响。发布主页或接受新预约前，请先填写本人性别。' : '你仍可浏览作品与已有预约。提交新预约前，请先填写本人性别。')
watch(() => store.account?.id, () => { editing.value = false })
onHide(() => { editing.value = false })
function open() { if (missing.value) editing.value = true }
function saved() { editing.value = false; emit('saved'); uni.showToast({ title: '个人资料已保存', icon: 'success' }) }
defineExpose({ open })
</script>

<template>
  <view v-if="missing" class="gender-profile-notice" role="status"><view><text>补充个人资料</text><text>{{ description }}</text></view><MakeupToolButton variant="text" :block="false" @tap="open">去填写</MakeupToolButton></view>
  <PersonalProfileEditor v-if="editing" :profile="profile" @close="editing = false" @saved="saved" />
</template>

<style scoped lang="scss">
.gender-profile-notice { display: flex; align-items: center; gap: 16rpx; padding: 22rpx 0; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); }
.gender-profile-notice > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.gender-profile-notice > view > text:first-child { font-size: 15px; font-weight: 700; }
.gender-profile-notice > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; line-height: 1.6; }
.gender-profile-notice :deep(.button) { flex: none; min-height: 44px; }
</style>

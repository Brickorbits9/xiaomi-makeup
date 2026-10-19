<script setup lang="ts">
import CloudImage from '@/components/CloudImage.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { onHide, onShareAppMessage, onShow } from '@dcloudio/uni-app'
import { UserRole } from '@makeup-tool/contracts'
import { isGender } from '@makeup-tool/validation'
import { genderLabel } from '@/utils/genderPresentation'
import ArtworkCard from '@/components/ArtworkCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import BrandLoading from '@/components/BrandLoading.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import PersonalProfileEditor from '@/components/PersonalProfileEditor.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import PageIntro from '@/components/PageIntro.vue'
import { activatePersonalProfileButton, personalAvatarDisplayPath } from '@/components/personalProfileAvatar'
import { runtimeConfig } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { requestLogin, requireRegisteredAction } from '@/utils/authAccess'
import { defaultShare } from '@/utils/share'

const store = useMakeupToolStore()
const browser = ref(false)
// #ifdef H5
browser.value = true
// #endif
const editing = ref(false)
const favoritesOpen = ref(false)
const settingsOpen = ref(false)
const demoOpen = ref(false)
const avatarFailed = ref(false)
const isArtist = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const isAdmin = computed(() => store.signedIn && store.sessionRole === UserRole.ADMIN)
const personalProfile = computed(() => ({ nickname: store.account?.personalProfile?.nickname || '小咪新朋友', avatar: store.account?.personalProfile?.avatar || '/static/avatars/cloud.svg', bio: store.account?.personalProfile?.bio || '', gender: store.account?.personalProfile?.gender }))
const name = computed(() => store.signedIn ? personalProfile.value.nickname : '小咪访客')
const avatar = computed(() => personalAvatarDisplayPath(avatarFailed.value || !store.signedIn ? '/static/avatars/xiami.png' : personalProfile.value.avatar))
const bio = computed(() => !store.signedIn ? '收藏灵感，预约喜欢的妆造。' : personalProfile.value.bio || '写下你的妆造偏好。')
const accountStatus = computed(() => !store.signedIn ? '尚未登录' : browser.value && store.account?.emailBound ? store.account.emailMasked || '邮箱已验证' : store.account?.phoneBound ? store.account.phoneMasked || '手机号已绑定' : '身份待验证')
watch(() => personalProfile.value.avatar, () => { avatarFailed.value = false })
watch(() => [store.signedIn, store.account?.id, store.account?.role, store.account?.phoneBound, store.account?.emailBound], () => { editing.value = false }, { flush: 'sync' })
// #ifdef H5
function onProfileKeydown(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLElement)) return
  if (!event.target.closest('.profile-page') || event.target.closest('.personal-profile-sheet')) return
  activatePersonalProfileButton(event)
}
onShow(() => { document.addEventListener('keydown', onProfileKeydown) })
onBeforeUnmount(() => { document.removeEventListener('keydown', onProfileKeydown) })
// #endif
onHide(() => {
  editing.value = false
  // #ifdef H5
  document.removeEventListener('keydown', onProfileKeydown)
  // #endif
})
onShareAppMessage(() => defaultShare)
function discover() { uni.switchTab({ url: '/pages/works/index' }) }
function openEditor() {
  if (!store.registered) { requestLogin({ intent: isArtist.value ? 'artist' : 'consumer' }); return }
  editing.value = true
}
function saved() { editing.value = false; uni.showToast({ title: '个人资料已保存', icon: 'success' }) }
function viewFavorites() {
  if (!requireRegisteredAction()) return
  favoritesOpen.value = true
  void nextTick(() => uni.pageScrollTo({ selector: '#profile-favorites', duration: 240 }))
}
function demoAdmin() { if (!requireRegisteredAction() || !runtimeConfig.allowAdminDemo) return; store.signInAsAdminDemo(); navigate('/pages/admin/operations') }
</script>

<template>
  <view class="page page--tab profile-page">
    <MakeupToolHeader title="我的" />
    <view class="profile-identity">
      <view class="identity-heading">
        <CloudImage class="identity-avatar" :src="avatar" mode="aspectFill" :aria-label="`${name}的头像`" @error="avatarFailed = true" />
        <view class="identity-copy"><PageIntro kicker="MY PROFILE" :title="name" compact /><text v-if="runtimeConfig.isDemo" class="demo-badge">本机演示</text><text class="identity-status">{{ accountStatus }}</text></view>
      </view>
      <text class="identity-bio" :class="{ 'identity-bio--empty': !store.account?.personalProfile?.bio }">{{ bio }}</text>
      <text v-if="store.registered" class="identity-gender">性别：{{ genderLabel(personalProfile.gender) }} · 本人填写</text>
      <view v-if="store.registered && !isGender(personalProfile.gender)" class="profile-completion"><text>预约与接约前需补充性别；你可以继续浏览作品和已有记录。</text><button @tap="openEditor">补充资料 <XiamiIcon name="chevron-right" :size="16" /></button></view>
      <button role="button" tabindex="0" class="edit-profile" @tap="openEditor"><XiamiIcon name="edit" :size="18" /><text>{{ store.registered ? '编辑资料' : '登录' }}</text></button>
      <button v-if="store.signedIn && !store.registered" class="pending-sign-out" @tap="store.signOut">退出当前登录</button>
    </view>

    <view class="profile-shortcuts" aria-label="我的快捷入口">
      <button role="button" tabindex="0" class="shortcut" @tap="requireRegisteredAction() && navigate('/pages/booking/index')"><XiamiIcon name="calendar" :size="24" /><view><text>我的预约</text></view><XiamiIcon class="shortcut__arrow" name="chevron-right" tone="muted" :size="18" /></button>
      <button role="button" tabindex="0" class="shortcut" :aria-expanded="favoritesOpen" aria-controls="profile-favorites" @tap="viewFavorites"><XiamiIcon name="heart" :size="24" /><view><text>我的收藏</text><text>{{ store.favoriteWorks.length ? `${store.favoriteWorks.length} 个作品` : '保存的灵感' }}</text></view><XiamiIcon class="shortcut__arrow" name="chevron-right" tone="muted" :size="18" /></button>
    </view>

    <view class="profile-section-heading"><text role="heading" aria-level="2">身份工作区</text></view>
    <view class="profile-menu">
      <button role="button" tabindex="0" v-if="isAdmin" @tap="requireRegisteredAction() && navigate('/pages/admin/operations')"><XiamiIcon name="shield" :size="22" /><view><text>管理团队工作台</text><text>审核与活动</text></view><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
      <button role="button" tabindex="0" v-else @tap="requireRegisteredAction() && navigate('/pages/workspace/index')"><XiamiIcon name="briefcase" :size="22" /><view><text>{{ isArtist ? '化妆师工作台' : '化妆师工作台' }}</text><text>{{ isArtist ? '预约与服务管理' : '申请入驻' }}</text></view><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
      <button role="button" tabindex="0" @tap="requireRegisteredAction() && navigate('/pages/match/index')"><XiamiIcon name="sparkle" :size="22" /><view><text>需求匹配</text></view><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
    </view>

    <view class="profile-section-heading"><text role="heading" aria-level="2">账户与设置</text></view>
    <view class="profile-menu">
      <button role="button" tabindex="0" @tap="requestLogin({ intent: isArtist ? 'artist' : 'consumer' })"><XiamiIcon name="phone" :size="22" /><view><text>{{ store.registered ? browser ? '账户与绑定' : '微信与手机号' : '登录 / 注册' }}</text><text v-if="store.signedIn">{{ browser ? `${store.account?.wechatBound ? '微信已关联 · ' : ''}${accountStatus}` : `微信已关联 · ${accountStatus}` }}</text></view><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
      <button role="button" tabindex="0" :aria-expanded="settingsOpen" aria-controls="profile-settings" @tap="requireRegisteredAction() && (settingsOpen = !settingsOpen)"><XiamiIcon name="settings" :size="22" /><view><text>帮助与设置</text></view><XiamiIcon :name="settingsOpen ? 'chevron-down' : 'chevron-right'" tone="muted" :size="18" /></button>
      <view v-if="settingsOpen" id="profile-settings" class="expanded-menu" role="region" aria-label="帮助与设置">
        <button role="button" tabindex="0" @tap="requireRegisteredAction() && navigate('/pages/feedback/index', { type: 'APP' })"><XiamiIcon name="help" :size="20" /><text>举报与反馈</text><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
        <button role="button" tabindex="0" @tap="requireRegisteredAction() && navigate('/pages/legal/index', { type: 'privacy' })"><XiamiIcon name="shield" :size="20" /><text>隐私说明</text><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
        <button role="button" tabindex="0" @tap="requireRegisteredAction() && navigate('/pages/legal/index', { type: 'about' })"><XiamiIcon name="brush" :size="20" /><text>关于小咪约妆</text><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button>
        <button role="button" tabindex="0" v-if="store.signedIn" class="sign-out" @tap="store.signOut"><text>退出登录</text><XiamiIcon name="logout" :size="18" /></button>
      </view>
    </view>

    <view v-if="favoritesOpen" id="profile-favorites" class="favorites-section" role="region" aria-label="我的收藏">
      <view class="profile-section-heading favorites-heading"><view><text role="heading" aria-level="2">我的收藏</text><text>{{ store.favoriteWorks.length }} 个作品</text></view><button role="button" tabindex="0" @tap="requireRegisteredAction() && (favoritesOpen = false)">收起收藏 <XiamiIcon name="chevron-down" tone="muted" :size="16" /></button></view>
      <view v-if="store.legacyFavoritesPending" class="legacy-favorites surface"><XiamiIcon name="heart" :size="22" /><view><text>这台设备有旧收藏</text><text>确认属于你后，再导入当前账户。</text></view><MakeupToolButton variant="text" :block="false" :loading="store.importingFavorites" loading-label="正在导入旧收藏" @tap="store.importLegacyFavorites()">导入</MakeupToolButton></view>
      <BrandLoading v-if="store.favoritesLoading" variant="inline" label="正在准备你的收藏" />
      <EmptyState v-else-if="store.favoritesError" title="收藏暂未加载" :description="store.favoritesError" action="重新加载" @action="store.loadAccountFavorites()" />
      <view v-else-if="store.favoriteWorks.length" class="favorite-grid"><ArtworkCard v-for="work in store.favoriteWorks" :key="work.id" :work="work" :artist="store.getPublicArtist(work.artistId)" :area-name="store.areaName(work.areaId)" :favorite="store.isFavorite(work.id)" :favorite-count="store.favoriteCount(work)" @favorite="requireRegisteredAction() && store.toggleFavorite(work.id)" @open="requireRegisteredAction() && navigate('/pages/works/detail', { id: work.id })" /></view>
      <EmptyState v-else title="还没有收藏" description="点亮作品上的爱心，保存灵感。" action="去看作品" @action="discover" />
    </view>

    <view v-if="runtimeConfig.isDemo && store.registered" class="demo-tools"><button role="button" tabindex="0" class="demo-toggle" :aria-expanded="demoOpen" aria-controls="profile-demo-tools" @tap="requireRegisteredAction() && (demoOpen = !demoOpen)"><view><text>演示工具</text><text>角色切换与重置</text></view><XiamiIcon :name="demoOpen ? 'chevron-down' : 'chevron-right'" tone="muted" :size="18" /></button><view v-if="demoOpen" id="profile-demo-tools" class="demo-actions"><button role="button" tabindex="0" v-if="runtimeConfig.allowAdminDemo && !isAdmin" @tap="demoAdmin"><text>进入管理团队端</text><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button><button role="button" tabindex="0" @tap="requireRegisteredAction() && store.resetDemo()"><text>重置本机演示数据</text><XiamiIcon name="chevron-right" tone="muted" :size="18" /></button></view></view>
    <PersonalProfileEditor v-if="editing" :profile="personalProfile" @close="editing = false" @saved="saved" />
  </view>
</template>

<style scoped lang="scss">
button::after { border: 0; }
.profile-identity { padding: 40rpx 0 32rpx; }
.identity-heading { display: flex; align-items: center; gap: 28rpx; }
.identity-avatar { width: 152rpx; height: 152rpx; flex: none; border: 1px solid var(--makeup-border); border-radius: 50%; background: var(--makeup-soft); }
.identity-copy { min-width: 0; flex: 1; }
.identity-label { display: flex; flex-wrap: wrap; align-items: center; gap: 10rpx; margin-bottom: 10rpx; color: var(--makeup-secondary); font-size: 12px; }
.identity-name { display: block; font-size: 24px; font-weight: 750; line-height: 1.3; overflow-wrap: anywhere; }
.identity-status { display: block; margin-top: 10rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.5; }
.identity-bio { display: block; margin-top: 24rpx; color: var(--makeup-text); font-size: 15px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.identity-bio--empty { color: var(--makeup-secondary); }
.identity-gender { display: block; margin-top: 12rpx; color: var(--makeup-secondary); font-size: 13px; }
.profile-completion { display: flex; align-items: center; gap: 16rpx; margin-top: 22rpx; padding: 20rpx 0; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); color: var(--makeup-secondary); font-size: 13px; }
.profile-completion > text { flex: 1; min-width: 0; }
.profile-completion > button { display: flex; align-items: center; gap: 6rpx; min-height: 44px; margin: 0; padding: 0; background: transparent; color: var(--makeup-primary); font-size: 13px; }
.edit-profile { min-height: 44px; margin: 24rpx 0 0; padding: 12rpx 24rpx; border: 1px solid var(--makeup-primary); border-radius: 16rpx; display: inline-flex; align-items: center; justify-content: center; gap: 14rpx; background: transparent; color: var(--makeup-primary); font-size: 14px; font-weight: 650; line-height: 1.4; }
.pending-sign-out { display: inline-flex; align-items: center; min-height: 44px; margin: 24rpx 0 0 16rpx; padding: 12rpx; background: transparent; color: var(--makeup-secondary); font-size: 14px; line-height: 1.4; }
.profile-shortcuts { padding: 24rpx 0; border-top: 1px solid var(--makeup-border); border-bottom: 1px solid var(--makeup-border); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.shortcut { min-height: 44px; margin: 0; padding: 12rpx 16rpx 12rpx 0; display: flex; align-items: center; gap: 14rpx; text-align: left; background: transparent; color: var(--makeup-primary); line-height: 1.4; }
.shortcut + .shortcut { border-left: 1px solid var(--makeup-border); padding-left: 24rpx; padding-right: 0; }
.shortcut > view { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 6rpx; color: var(--makeup-text); }
.shortcut > view > text:first-child { font-size: 15px; font-weight: 700; }
.shortcut > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.shortcut > .shortcut__arrow { color: var(--makeup-secondary); }
.profile-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 18rpx; margin: 36rpx 0 16rpx; }
.profile-section-heading > text:first-child { font-size: 16px; font-weight: 700; }
.profile-menu { padding: 0 24rpx; box-shadow: none; }
.profile-menu > button { width: 100%; min-height: 44px; margin: 0; padding: 24rpx 0; border-bottom: 1px solid var(--makeup-border); display: flex; align-items: center; gap: 18rpx; background: transparent; color: var(--makeup-primary); text-align: left; line-height: 1.5; }
.profile-menu > button:last-child { border-bottom: 0; }
.profile-menu > button > view { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; color: var(--makeup-text); }
.profile-menu > button > view > text:first-child { font-size: 15px; font-weight: 650; }
.profile-menu > button > view > text:last-child { color: var(--makeup-secondary); font-size: 13px; }
.expanded-menu { padding: 0 0 12rpx 62rpx; }
.expanded-menu button { width: 100%; min-height: 44px; margin: 0; padding: 18rpx 0; border-bottom: 1px solid var(--makeup-border); display: flex; align-items: center; justify-content: space-between; gap: 16rpx; background: transparent; color: var(--makeup-secondary); font-size: 14px; text-align: left; line-height: 1.5; }
.expanded-menu button:last-child { border-bottom: 0; }
.expanded-menu .sign-out { color: var(--makeup-error); }
.legacy-favorites { display: flex; align-items: center; gap: 12px; padding: 12px; margin-bottom: 16px; }
.legacy-favorites > view { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.legacy-favorites > view > text:first-child { font-size: 14px; font-weight: 600; }
.legacy-favorites > view > text:last-child { font-size: 12px; color: var(--makeup-secondary); }
.legacy-favorites > .button { width: auto; }
.favorites-section { scroll-margin-top: 24rpx; }
.favorites-heading > view { display: flex; align-items: baseline; gap: 12rpx; }
.favorites-heading > view > text:first-child { font-size: 16px; font-weight: 700; }
.favorites-heading > view > text:last-child { color: var(--makeup-secondary); font-size: 12px; }
.favorites-heading > button { min-height: 44px; margin: 0; padding: 8rpx 0 8rpx 12rpx; display: flex; align-items: center; gap: 8rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
.favorite-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24rpx; }
.demo-tools { margin-top: 32rpx; padding-top: 12rpx; border-top: 1px solid var(--makeup-border); }
.demo-toggle { width: 100%; min-height: 44px; margin: 0; padding: 12rpx 0; display: flex; align-items: center; justify-content: space-between; background: transparent; color: var(--makeup-secondary); text-align: left; }
.demo-toggle > view { display: flex; flex-direction: column; gap: 4rpx; }
.demo-toggle > view > text:first-child { font-size: 14px; font-weight: 650; }
.demo-toggle > view > text:last-child { font-size: 12px; }
.demo-actions > button { width: 100%; min-height: 44px; margin: 0; padding: 16rpx 0; display: flex; align-items: center; justify-content: space-between; background: transparent; color: var(--makeup-secondary); font-size: 14px; text-align: left; }
@media (max-width: 360px) { .shortcut { gap: 10rpx; padding-right: 12rpx; } .shortcut + .shortcut { padding-left: 16rpx; } .shortcut > .shortcut__arrow { display: none; } .identity-avatar { width: 136rpx; height: 136rpx; } .identity-name { font-size: 22px; } .expanded-menu { padding-left: 40rpx; } }

.profile-menu { border-top: 1px solid var(--makeup-border); }
.profile-menu > button { min-height: 76px !important; padding: 24rpx 0; }
.profile-menu > button > view > text:last-child { font-size: 14px; }
.profile-menu > button > view > text:only-child { font-size: 16px; color: var(--makeup-text); font-weight: 600; }
.shortcut > view > text:only-child { font-size: 15px; color: var(--makeup-text); }
.expanded-menu { padding-left: 0; border-left: 0; }
.expanded-menu > button { gap: 16rpx; min-height: 64px; }
.expanded-menu > button > text { flex: 1; }
.identity-copy { gap: 8rpx; }
.profile-menu { padding: 0; }
</style>

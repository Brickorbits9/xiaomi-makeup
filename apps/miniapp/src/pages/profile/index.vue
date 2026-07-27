<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { UserRole } from '@aphro/contracts'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { navigate } from '@/utils/navigation'
import { getMe, hasApiSession, runtimeConfig, wechatLogin } from '@/services/api'

const store = useAphroStore()
const uniApi = uni
const { currentUser, activeArea, activeRole, favoritePosts } = storeToRefs(store)
const roleLabel = computed(() => ({ [UserRole.CONSUMER]: '消费者', [UserRole.ARTIST]: '认证妆造师', [UserRole.ADMIN]: '平台管理员' })[activeRole.value])
const apiLoggedIn = ref(hasApiSession())
const loginLoading = ref(false)
const menu = [
  { label: '我的收藏', note: '作品与灵感', path: '/pages/favorites/index' }, { label: '我的预约', note: '查看订单与状态', tab: '/pages/orders/index' },
  { label: '成为 Aphro 妆造师', note: '认证申请与审核状态', path: '/pages/verification/index' }, { label: '设置与协议', note: '隐私、反馈与账号', path: '/pages/settings/index' },
]

async function loginWithWechat() {
  loginLoading.value = true
  try {
    const profile = await uni.getUserProfile({ desc: '用于展示头像、昵称并完成 Aphro 注册登录' })
    const session = await wechatLogin({ nickname: profile.userInfo.nickName, avatar: profile.userInfo.avatarUrl })
    currentUser.value.nickname = session.user.nickname
    currentUser.value.avatar = session.user.avatar
    currentUser.value.roles = [session.user.role]
    activeRole.value = session.user.role
    store.persist()
    apiLoggedIn.value = true
    uni.showToast({ title: '微信登录成功', icon: 'success' })
  } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '登录失败', icon: 'none' }) }
  finally { loginLoading.value = false }
}
onShow(async () => {
  if (!runtimeConfig.isApi || !hasApiSession()) return
  try { const user = await getMe(); currentUser.value.nickname = user.nickname; currentUser.value.avatar = user.avatar; currentUser.value.roles = [user.role]; activeRole.value = user.role; store.persist(); apiLoggedIn.value = true } catch { apiLoggedIn.value = false }
})
</script>
<template>
  <view class="page page--tab">
    <AphroHeader title="我的" eyebrow="PROFILE" />
    <view class="identity"><view class="identity__avatar">{{ currentUser.nickname.slice(0, 1) }}</view><view class="identity__body"><text class="identity__name">{{ currentUser.nickname }}</text><text class="identity__area">⌾ {{ activeArea?.name }}</text></view><StatusBadge :label="roleLabel" :tone="activeRole === UserRole.CONSUMER ? 'muted' : 'gold'" /></view>
    <view v-if="runtimeConfig.isApi" class="api-login"><view><text>{{ apiLoggedIn ? '已连接 Aphro 账号' : '微信授权登录' }}</text><text>{{ apiLoggedIn ? '身份与账号状态由统一 API 管理' : '登录后可提交认证、上传作品和举报内容' }}</text></view><button :disabled="apiLoggedIn || loginLoading" @tap="loginWithWechat">{{ apiLoggedIn ? '已登录' : loginLoading ? '登录中…' : '微信登录' }}</button></view>
    <view v-else class="demo-role"><view><text>演示身份</text><text>用于验收消费者、妆造师和管理员权限；正式版由服务端角色决定。</text></view><view class="demo-role__choices"><button v-for="role in UserRole" :key="role" :class="{ active: activeRole === role }" @tap="store.setActiveRole(role)">{{ role === UserRole.CONSUMER ? '消费者' : role === UserRole.ARTIST ? '妆造师' : '管理员' }}</button></view></view>
    <view v-if="activeRole === UserRole.ARTIST" class="workspace" @tap="navigate('/pages/studio/index')"><text class="eyebrow">MY STUDIO</text><text class="workspace__title">进入我的工作室</text><text class="workspace__body">今日安排、待确认订单、作品、服务与档期</text><text class="workspace__arrow">›</text></view>
    <view v-if="activeRole === UserRole.ADMIN" class="workspace workspace--admin" @tap="navigate('/pages/admin/index')"><text class="eyebrow">ADMIN REVIEW</text><text class="workspace__title">进入审核管理</text><text class="workspace__body">认证、作品、服务、风险内容与热门地区</text><text class="workspace__arrow">›</text></view>
    <view class="quick-stats"><view><text>{{ store.orders.filter((order) => order.consumerId === currentUser.id).length }}</text><text>预约</text></view><view><text>{{ favoritePosts.length }}</text><text>收藏</text></view><view><text>{{ store.comments.filter((comment) => comment.userId === currentUser.id).length }}</text><text>评论</text></view></view>
    <view class="menu"><button v-for="item in menu" :key="item.label" @tap="item.tab ? uniApi.switchTab({ url: item.tab }) : navigate(item.path || '')"><view><text>{{ item.label }}</text><text>{{ item.note }}</text></view><text class="menu__arrow">›</text></button></view>
  </view>
</template>
<style scoped lang="scss">
.identity { padding: 38rpx 0 32rpx; display: flex; align-items: center; gap: 20rpx; }.identity__avatar { width: 112rpx; height: 112rpx; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--aphro-stone); color: var(--aphro-paper); font-family: Didot, serif; font-size: 38rpx; }.identity__body { flex: 1; }.identity__name { display: block; font-family: "Songti SC", STSong, serif; font-size: 40rpx; }.identity__area { display: block; margin-top: 8rpx; color: var(--aphro-muted); font-size: 22rpx; }
.demo-role { padding: 24rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); }.demo-role > view:first-child text { display: block; }.demo-role > view:first-child text:first-child { font-weight: 600; }.demo-role > view:first-child text:last-child { margin-top: 5rpx; color: var(--aphro-muted); font-size: 20rpx; }.demo-role__choices { margin-top: 18rpx; display: flex; gap: 10rpx; }.demo-role__choices button { flex: 1; min-height: 72rpx; margin: 0; padding: 0; border: 1rpx solid var(--aphro-line); border-radius: 12rpx; background: transparent; color: var(--aphro-muted); font-size: 21rpx; }.demo-role__choices button.active { border-color: var(--aphro-graphite); background: var(--aphro-graphite); color: var(--aphro-paper); }
.api-login { padding: 24rpx; display: flex; align-items: center; gap: 20rpx; border: 1rpx solid var(--aphro-line); border-radius: 16rpx; background: var(--aphro-paper); }.api-login > view { flex: 1; }.api-login text { display: block; }.api-login text:first-child { font-weight: 600; }.api-login text:last-child { margin-top: 6rpx; color: var(--aphro-muted); font-size: 20rpx; }.api-login button { min-width: 150rpx; min-height: 70rpx; margin: 0; padding: 0 20rpx; border-radius: 999rpx; background: var(--aphro-graphite); color: var(--aphro-paper); font-size: 21rpx; }
.workspace { position: relative; margin-top: 24rpx; padding: 32rpx 100rpx 32rpx 28rpx; overflow: hidden; border-radius: 18rpx; background: var(--aphro-stone); }.workspace--admin { background: #c7bbb3; }.workspace__title { display: block; margin-top: 9rpx; font-family: "Songti SC", STSong, serif; font-size: 36rpx; }.workspace__body { display: block; margin-top: 8rpx; color: #625a52; font-size: 22rpx; }.workspace__arrow { position: absolute; right: 30rpx; top: 50%; transform: translateY(-50%); color: rgba(251,249,245,.8); font-family: serif; font-size: 72rpx; }
.quick-stats { margin-top: 30rpx; padding: 28rpx 0; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1rpx solid var(--aphro-line); border-bottom: 1rpx solid var(--aphro-line); }.quick-stats view { text-align: center; border-right: 1rpx solid var(--aphro-line); }.quick-stats view:last-child { border: 0; }.quick-stats text { display: block; }.quick-stats text:first-child { font-family: serif; font-size: 32rpx; }.quick-stats text:last-child { margin-top: 4rpx; color: var(--aphro-muted); font-size: 20rpx; }
.menu { margin-top: 26rpx; }.menu button { width: 100%; min-height: 122rpx; margin: 0; padding: 0; display: flex; align-items: center; gap: 20rpx; border-bottom: 1rpx solid var(--aphro-line); background: transparent; color: var(--aphro-graphite); text-align: left; }.menu button view { flex: 1; }.menu button view text { display: block; }.menu button view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 29rpx; }.menu button view text:last-child { margin-top: 5rpx; color: var(--aphro-muted); font-size: 21rpx; }.menu__arrow { color: var(--aphro-gold); font-family: serif; font-size: 44rpx; }
</style>

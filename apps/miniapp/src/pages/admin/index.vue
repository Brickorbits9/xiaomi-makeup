<script setup lang="ts">
import { computed, ref } from 'vue'
import { ContentReviewStatus, UserRole, VerificationStatus } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'

const store = useAphroStore()
const uniApi = uni
const tab = ref<'verification' | 'content' | 'area' | 'audit'>('verification')
const applications = computed(() => store.verificationApplications.filter((item) => [VerificationStatus.PENDING, VerificationStatus.NEED_MORE_INFO].includes(item.status)))
const pendingPosts = computed(() => store.posts.filter((post) => post.reviewStatus === ContentReviewStatus.PENDING))
function act(run: () => void, message: string) { try { run(); uni.showToast({ title: message, icon: 'none' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '操作失败', icon: 'none' }) } }
</script>
<template>
  <view class="page">
    <AphroHeader back title="审核管理" eyebrow="ADMIN" />
    <template v-if="store.activeRole === UserRole.ADMIN">
      <view class="admin-warning">演示管理页只提供最小审核闭环。管理员不参与 C2C 交易，所有审核动作写入审计日志。</view>
      <scroll-view class="tabs" scroll-x :show-scrollbar="false"><view><button :class="{ active: tab === 'verification' }" @tap="tab = 'verification'">认证 {{ applications.length }}</button><button :class="{ active: tab === 'content' }" @tap="tab = 'content'">内容 {{ pendingPosts.length }}</button><button :class="{ active: tab === 'area' }" @tap="tab = 'area'">地区</button><button :class="{ active: tab === 'audit' }" @tap="tab = 'audit'">审计</button></view></scroll-view>
      <template v-if="tab === 'verification'">
        <view v-if="applications.length" class="queue"><view v-for="application in applications" :key="application.id" class="review-card surface"><view class="review-card__head"><view><text>{{ application.realNameMasked }}</text><text>{{ application.serviceArea }}</text></view><StatusBadge :label="application.status === VerificationStatus.PENDING ? '待审核' : '需补充'" tone="gold" /></view><text class="review-card__bio">{{ application.bio }}</text><text class="review-card__meta">技能：{{ application.skills.join(' · ') }} · 代表作品 {{ application.representativePostIds.length }} 个</text><view class="review-card__actions"><button @tap="act(() => store.reviewVerification(application.id, false, '请补充更清晰的代表作品与服务经验说明'), '已要求补充材料')">需补充</button><button @tap="act(() => store.reviewVerification(application.id, true, '身份与代表作品测试审核通过'), '认证已通过')">审核通过</button></view></view></view>
        <EmptyState v-else title="认证队列已清空" description="新的认证申请会出现在这里。" />
      </template>
      <template v-if="tab === 'content'">
        <view v-if="pendingPosts.length" class="queue"><view v-for="post in pendingPosts" :key="post.id" class="review-card surface"><view class="review-card__head"><view><text>{{ post.title }}</text><text>{{ store.getArtist(post.artistId)?.displayName }}</text></view><StatusBadge label="待审核" tone="gold" /></view><text class="review-card__bio">{{ post.content || '无作品说明' }}</text><text class="review-card__meta">标签：{{ post.tags.join(' · ') }} · 上传者已确认展示权</text><view class="review-card__actions"><button @tap="act(() => store.reviewPost(post.id, false), '作品已驳回')">驳回</button><button @tap="act(() => store.reviewPost(post.id, true), '作品已公开')">通过</button></view></view></view>
        <EmptyState v-else title="内容队列已清空" description="待审核作品与服务会出现在这里。" />
      </template>
      <template v-if="tab === 'area'"><view class="areas"><view v-for="area in store.areas" :key="area.id" class="area"><view><text>{{ area.name }}</text><text>{{ area.description }}</text></view><StatusBadge :label="area.status" :tone="area.status === 'HOT' ? 'gold' : 'muted'" /><button @tap="act(() => store.toggleHotArea(area.id), '地区状态已更新')">{{ area.status === 'HOT' ? '取消热门' : '设为热门' }}</button></view></view><view class="test-banner">MVP 只启用“广州大学城·小谷围岛”。没有真实数据时不展示虚假的热度上涨或需求预测。</view></template>
      <template v-if="tab === 'audit'"><view v-if="store.auditLogs.length" class="audit"><view v-for="log in store.auditLogs" :key="log.id"><text>{{ log.action }} · {{ log.targetType }}</text><text>{{ log.reason }}</text><text>{{ log.createdAt.replace('T', ' ').slice(0, 16) }} · {{ log.actorId }}</text></view></view><EmptyState v-else title="暂无审计记录" description="审核认证、内容或地区后，操作人、时间、理由和状态会记录在这里。" /></template>
    </template>
    <EmptyState v-else title="需要管理员权限" description="非管理员调用审核功能会被服务端拒绝并记录安全日志。" action="返回我的" @action="uniApi.switchTab({ url: '/pages/profile/index' })" />
  </view>
</template>
<style scoped lang="scss">
.admin-warning { margin: 22rpx 0; padding: 22rpx; border-left: 4rpx solid var(--aphro-risk); background: rgba(146,119,117,.08); color: var(--aphro-muted); font-size: 21rpx; }.tabs { width: calc(100% + 40rpx); }.tabs > view { display: flex; gap: 8rpx; padding-right: 40rpx; border-bottom: 1rpx solid var(--aphro-line); }.tabs button { flex: none; min-height: 82rpx; margin: 0; padding: 0 24rpx; border-bottom: 3rpx solid transparent; background: transparent; color: var(--aphro-muted); font-size: 23rpx; }.tabs button.active { border-color: var(--aphro-gold); color: var(--aphro-graphite); font-weight: 600; }
.queue { padding-top: 26rpx; display: flex; flex-direction: column; gap: 20rpx; }.review-card { padding: 26rpx; }.review-card__head { display: flex; align-items: center; gap: 20rpx; }.review-card__head > view { flex: 1; }.review-card__head text { display: block; }.review-card__head text:first-child { font-family: "Songti SC", STSong, serif; font-size: 31rpx; }.review-card__head text:last-child { color: var(--aphro-muted); font-size: 21rpx; }.review-card__bio { display: block; margin-top: 20rpx; font-size: 24rpx; }.review-card__meta { display: block; margin-top: 12rpx; color: var(--aphro-muted); font-size: 20rpx; }.review-card__actions { margin-top: 24rpx; display: flex; gap: 12rpx; }.review-card__actions button { flex: 1; min-height: 82rpx; margin: 0; padding: 0; border: 1rpx solid var(--aphro-graphite); border-radius: 12rpx; background: transparent; color: var(--aphro-graphite); font-size: 22rpx; }.review-card__actions button:last-child { background: var(--aphro-graphite); color: var(--aphro-paper); }
.areas { border-top: 1rpx solid var(--aphro-line); }.area { min-height: 142rpx; padding: 22rpx 0; display: flex; align-items: center; gap: 12rpx; border-bottom: 1rpx solid var(--aphro-line); }.area > view { flex: 1; }.area > view text { display: block; }.area > view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 27rpx; }.area > view text:last-child { margin-top: 5rpx; color: var(--aphro-muted); font-size: 19rpx; }.area button { min-height: 72rpx; margin: 0; padding: 0 12rpx; border: 1rpx solid var(--aphro-line); border-radius: 10rpx; background: transparent; color: var(--aphro-muted); font-size: 19rpx; }.audit { border-top: 1rpx solid var(--aphro-line); }.audit > view { padding: 24rpx 0; border-bottom: 1rpx solid var(--aphro-line); }.audit text { display: block; }.audit text:first-child { font-family: "Songti SC", STSong, serif; font-size: 25rpx; }.audit text:nth-child(2) { margin-top: 6rpx; font-size: 22rpx; }.audit text:last-child { margin-top: 6rpx; color: var(--aphro-muted); font-size: 18rpx; }
</style>

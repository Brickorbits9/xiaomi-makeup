<script setup lang="ts">
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import { useAphroStore } from '@/stores/aphro'

const store = useAphroStore()
function reset() {
  uni.showModal({ title: '重置演示数据', content: '将清除本地创建的预约、消息、互动与身份切换，恢复初始状态。', confirmText: '确认重置', confirmColor: '#927775', success: ({ confirm }) => { if (confirm) { store.resetDemo(); uni.showToast({ title: '已恢复初始演示数据', icon: 'none' }) } } })
}
function placeholder(title: string) { uni.showModal({ title, content: 'MVP 已预留入口；正式上线前需接入客服、法务文本与账号注销云函数。', showCancel: false }) }
</script>
<template>
  <view class="page">
    <AphroHeader back title="设置与协议" eyebrow="SETTINGS" />
    <view class="settings"><button @tap="placeholder('隐私政策')"><view><text>隐私政策</text><text>当前同意版本：{{ store.currentUser.privacyVersion }}</text></view><text>›</text></button><button @tap="placeholder('用户协议')"><view><text>用户协议与 C2C 服务规则</text><text>真实支付上线前需重新确认费用、退款与责任</text></view><text>›</text></button><button @tap="placeholder('反馈与投诉')"><view><text>反馈与投诉</text><text>请保留订单编号，便于核对状态与必要审计记录</text></view><text>›</text></button><button @tap="placeholder('账号注销')"><view><text>账号注销与内容删除申请</text><text>正式版通过云函数处理并保留合规审计</text></view><text>›</text></button></view>
    <view class="privacy-note"><text>位置与身份材料</text><text>公开页面只显示到热门地区/片区；本演示不使用真实身份证照片。敏感资料正式接入时必须使用安全引用并限制访问。</text></view>
    <view class="reset"><AphroButton variant="danger" @tap="reset">重置本地演示数据</AphroButton></view>
    <text class="version">APHRO MVP · v1.0 · 2026.07</text>
  </view>
</template>
<style scoped lang="scss">
.settings { margin-top: 20rpx; border-top: 1rpx solid var(--aphro-line); }.settings button { width: 100%; min-height: 132rpx; margin: 0; padding: 0; display: flex; align-items: center; gap: 20rpx; border-bottom: 1rpx solid var(--aphro-line); background: transparent; color: var(--aphro-graphite); text-align: left; }.settings button view { flex: 1; }.settings button view text { display: block; }.settings button view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 28rpx; }.settings button view text:last-child { margin-top: 7rpx; color: var(--aphro-muted); font-size: 20rpx; }.settings button > text { color: var(--aphro-gold); font-family: serif; font-size: 42rpx; }
.privacy-note { margin-top: 42rpx; padding: 26rpx; border-left: 4rpx solid var(--aphro-gold); background: rgba(181,154,106,.08); color: var(--aphro-muted); font-size: 22rpx; }.privacy-note text { display: block; }.privacy-note text:first-child { margin-bottom: 7rpx; color: var(--aphro-graphite); font-weight: 600; }.reset { margin-top: 50rpx; }.version { display: block; margin: 46rpx 0; color: var(--aphro-muted); font-size: 18rpx; letter-spacing: 2rpx; text-align: center; }
</style>

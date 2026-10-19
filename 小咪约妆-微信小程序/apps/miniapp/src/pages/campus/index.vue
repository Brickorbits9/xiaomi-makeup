<script setup lang="ts">
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import PageIntro from '@/components/PageIntro.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import { campusPilot } from '@/data/campusPilot'
import { CAMPUS_AREAS } from '@makeup-tool/validation'
import { navigate, switchTab } from '@/utils/navigation'
import { registeredUiAction } from '@/utils/registeredUi'
function openPrivacy() { navigate('/pages/legal/index?type=privacy') }
</script>

<template>
  <view class="page campus-page">
    <MakeupToolHeader back title="校园约妆计划" />
    <PageIntro kicker="MILOW ON CAMPUS" title="从校园里的每一次约妆开始" description="小咪约妆 · 校园内妆造预约服务一站式平台" icon="brush" />

    <view class="campus-intro">
      <text class="campus-kicker">当前开放校园</text>
      <text v-for="name in campusPilot.openCampusNames" :key="name" class="campus-title">{{ name }}</text>
      <text class="campus-body">为日常、毕业照、社团演出和校园拍摄整理妆造需求，连接合适的化妆师。先做好已开放校园，再根据试点经验逐步拓展。</text>
      <text class="campus-note">校区范围用于服务与推广，不代表已完成校内身份认证或取得学校官方合作。</text>
      <button class="campus-link" @tap="registeredUiAction(() => navigate('/pages/match/index'))">整理我的约妆需求 <XiamiIcon name="arrow-right" :size="18" /></button>
    </view>

    <view class="campus-section">
      <text class="campus-kicker">01 / 线上预约</text>
      <text class="campus-heading">先看作品，再把安排说清楚</text>
      <text class="campus-body">浏览作品与服务 → 补齐男 / 女性别资料 → 同性优先匹配 → 微信确认方案、费用和地点 → 回平台申请预约 → 化妆师确认。</text>
      <text class="campus-body">化妆师可选择仅服务同性消费者，或愿意服务所有消费者。异性预约仅向明确接受所有消费者的化妆师开放；提交与接约时都会重新检查。</text>
      <text class="campus-note">性别由本人填写，不从自拍、姓名或头像推断。平台管理预约时间，费用和取消约定仍需双方确认。</text>
    </view>

    <view class="campus-section campus-section--studio">
      <view class="campus-heading-row"><text class="campus-kicker">02 / 线下工作室</text><text class="campus-status">{{ campusPilot.studioStatus }}</text></view>
      <text class="campus-heading">一个可以安心沟通妆造的地方</text>
      <text class="campus-body">{{ campusPilot.studioPlan }}</text>
      <text class="campus-body">{{ campusPilot.venuePlan }}</text>
      <text class="campus-note">筹备期间，请双方确认校内允许妆造、明亮开放且交通方便的公共场所；不要把尚未开放的工作室填作已约定地点。</text>
    </view>

    <view class="campus-section">
      <text class="campus-kicker">03 / 透明化妆间</text>
      <text class="campus-heading">让服务、用品与合作看得明白</text>
      <text class="campus-body">计划公开场地规则、服务流程、用品信息和卫生安排。妆前说明所需接触与操作，征得同意后进行；不舒适时可以提出暂停。</text>
      <text class="campus-body">未来可探索品牌展示与小样试用，付费推广会明确标识赞助方。试用由用户自愿选择，服务同意不等于拍摄或宣传授权。</text>
      <text class="campus-note">“透明”指服务信息清楚，不代表开放拍摄或直播。当前没有已确认的场地、品牌合作或小样供应；自拍与客户档案不用于广告。</text>
    </view>

    <view class="campus-section">
      <text class="campus-kicker">04 / 逐步扩校</text>
      <text class="campus-heading">先试点，再复制经验</text>
      <view class="campus-roadmap"><text v-for="area in CAMPUS_AREAS" :key="area.id" :class="{ 'campus-roadmap__open': area.enabled }">{{ area.name }} · {{ area.enabled ? '已开放' : '暂未开放' }}</text></view>
      <text class="campus-body">结合真实供需、反馈处理能力和场地管理经验复盘，再决定下一步范围。面向社会开放属于更远期规划。</text>
    </view>

    <view class="campus-footer">
      <button class="campus-link" @tap="registeredUiAction(() => switchTab('/pages/works/index'))">看看校园妆造作品 <XiamiIcon name="arrow-right" :size="18" /></button>
      <button class="campus-link" @tap="openPrivacy">了解资料与隐私 <XiamiIcon name="chevron-right" :size="18" /></button>
      <button class="campus-link" @tap="registeredUiAction(() => navigate('/pages/feedback/index'))">反馈问题或合作想法 <XiamiIcon name="chevron-right" :size="18" /></button>
    </view>
  </view>
</template>

<style scoped lang="scss">
.campus-intro { padding: 28rpx 0 32rpx; border-top: 1px solid var(--makeup-border); }
.campus-kicker { display: block; color: var(--makeup-primary); font-size: 12px; line-height: 1.6; letter-spacing: 1px; }
.campus-title { display: block; margin-top: 12rpx; color: var(--makeup-text); font-size: 20px; font-weight: 600; line-height: 1.6; }
.campus-body { display: block; margin-top: 18rpx; color: var(--makeup-text); font-size: 15px; line-height: 1.85; }
.campus-note { display: block; margin-top: 18rpx; color: var(--makeup-secondary); font-size: 13px; line-height: 1.8; }
.campus-section { padding: 36rpx 0; border-top: 1px solid var(--makeup-border); }
.campus-section--studio { margin: 0 -16rpx; padding: 32rpx 16rpx; background: var(--makeup-soft); border-radius: 12px; border: 0; }
.campus-heading-row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.campus-heading { display: block; margin-top: 12rpx; color: var(--makeup-text); font-size: 20px; font-weight: 600; line-height: 1.6; }
.campus-status { flex: none; color: var(--makeup-primary); font-size: 12px; font-weight: 600; }
.campus-roadmap { margin-top: 24rpx; padding-left: 24rpx; border-left: 2px solid var(--makeup-primary); display: flex; flex-direction: column; gap: 20rpx; color: var(--makeup-secondary); font-size: 14px; line-height: 1.6; }
.campus-roadmap .campus-roadmap__open { color: var(--makeup-primary); font-weight: 600; }
.campus-footer { padding: 16rpx 0 32rpx; border-top: 1px solid var(--makeup-border); }
.campus-link { width: 100%; margin: 16rpx 0 0; min-height: 48px; padding: 16rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; background: transparent; color: var(--makeup-primary); font-size: 15px; line-height: 1.6; text-align: left; }
.campus-link:active { opacity: .72; }
</style>

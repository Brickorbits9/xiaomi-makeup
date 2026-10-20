<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UserRole } from '@makeup-tool/contracts'
import type { AnalyticsSource, AnalyticsSummary } from '../../../../packages/contracts/src/analytics'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { getAnalyticsSummary } from '@/services/analytics'
import BrandLoading from './BrandLoading.vue'
import XiamiIcon from './XiamiIcon.vue'

const store = useMakeupToolStore()
const expanded = ref(false), dailyOpen = ref(false), busy = ref(false), error = ref('')
const windowDays = ref<7 | 30>(7)
const summary = ref<AnalyticsSummary>()
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.ADMIN && store.identityVerified)
const today = computed(() => summary.value?.days.at(-1))
const sourceLabels: Record<AnalyticsSource, string> = { direct: '直接访问', wechat: '微信', xiaohongshu: '小红书', douyin: '抖音', campus: '校园推广', other: '其他来源' }
const sources = computed(() => Object.entries(summary.value?.sources || {}).map(([key, value]) => ({ key: key as AnalyticsSource, ...value })).sort((a, b) => b.pageViews - a.pageViews))
const maxSource = computed(() => Math.max(1, ...sources.value.map((item) => item.pageViews)))
let revision = 0
async function load() {
  if (!allowed.value) return
  const version = ++revision
  busy.value = true; error.value = ''
  try { const result = await getAnalyticsSummary(windowDays.value); if (version === revision && allowed.value) summary.value = result }
  catch (cause) { if (version === revision && allowed.value) error.value = cause instanceof Error ? cause.message : '统计加载失败' }
  finally { if (version === revision) busy.value = false }
}
function toggle() { expanded.value = !expanded.value; if (expanded.value) void load() }
function select(days: 7 | 30) { if (busy.value || days === windowDays.value) return; windowDays.value = days; void load() }
function number(value?: number) { return summary.value?.configured ? (value ?? 0).toLocaleString('zh-CN') : '—' }
watch(allowed, (value) => { if (!value) { revision++; summary.value = undefined; expanded.value = false; busy.value = false; error.value = '' } })
onBeforeUnmount(() => { revision++ })
</script>

<template>
  <view v-if="allowed" class="analytics">
    <button class="analytics-toggle" :aria-expanded="expanded" @tap="toggle"><view><text class="analytics-kicker">GROWTH OVERVIEW</text><text class="analytics-title">数据概览</text></view><XiamiIcon :name="expanded ? 'chevron-down' : 'chevron-right'" :size="20" /></button>
    <template v-if="expanded">
      <view class="analytics-toolbar"><view class="analytics-period"><button :class="{ active: windowDays === 7 }" :disabled="busy" @tap="select(7)">近 7 天</button><button :class="{ active: windowDays === 30 }" :disabled="busy" @tap="select(30)">近 30 天</button></view><button class="analytics-refresh" :disabled="busy" @tap="load">刷新</button></view>
      <BrandLoading v-if="busy" variant="inline" label="正在准备数据概览" />
      <view v-if="error" class="form-error"><text>{{ error }}</text><button :disabled="busy" @tap="load">重试</button></view>
      <template v-if="summary">
        <text v-if="!summary.configured" class="analytics-note">统计尚未启用。部署时配置服务端统计密钥后开始记录。</text>
        <view class="analytics-metrics"><view><text>{{ number(today?.visitors) }}</text><text>今日访客 UV</text></view><view><text>{{ number(today?.pageViews) }}</text><text>今日浏览 PV</text></view><view><text>{{ number(today?.activeUsers) }}</text><text>今日活跃用户</text></view><view><text>{{ number(summary.totals.registrations) }}</text><text>期间新注册</text></view></view>
        <view class="analytics-funnel"><text class="analytics-subtitle">预约进展</text><view class="analytics-funnel__items"><view><text>{{ number(summary.totals.contactClicks) }}</text><text>联系点击</text></view><XiamiIcon name="chevron-right" :size="16" /><view><text>{{ number(summary.totals.bookingRequested) }}</text><text>预约申请</text></view><XiamiIcon name="chevron-right" :size="16" /><view><text>{{ number(summary.totals.cohortConfirmed) }}</text><text>申请已确认</text></view></view><text class="analytics-note">申请确认率 {{ summary.configured && summary.bookingConfirmationRate !== null ? (summary.bookingConfirmationRate * 100).toFixed(1) + '%' : '—' }} · 按期间提交的预约计算，包含之后确认。</text></view>
        <view class="analytics-fulfillment"><text class="analytics-subtitle">履约记录</text><view class="analytics-fulfillment__items"><view><text>{{ number(summary.totals.bookingCompleted) }}</text><text>服务完成</text></view><view><text>{{ number(summary.totals.bookingCancelled) }}</text><text>预约取消</text></view><view><text>{{ number(summary.totals.bookingDeclined) }}</text><text>化妆师婉拒</text></view></view><text class="analytics-note">按期间实际提交的状态变更统计；婉拒仅含化妆师主动处理，不含超时关闭。曾确认的预约不等于已完成服务。仅记录本版本上线后的变更，历史记录未回填；当前不统计成交额或收入。</text></view>
        <view class="analytics-sources"><text class="analytics-subtitle">访问来源</text><view v-for="item in sources" :key="item.key" class="analytics-source"><text>{{ sourceLabels[item.key] }}</text><view class="analytics-source__track"><view :style="{ width: (item.pageViews / maxSource * 100) + '%' }" /></view><text>{{ number(item.pageViews) }}</text></view></view>
        <button class="analytics-daily-toggle" :aria-expanded="dailyOpen" @tap="dailyOpen = !dailyOpen"><text>{{ dailyOpen ? '收起每日数据' : '查看每日数据' }}</text><XiamiIcon :name="dailyOpen ? 'chevron-down' : 'chevron-right'" :size="18" /></button>
        <view v-if="dailyOpen" class="analytics-daily"><view class="analytics-daily__row analytics-daily__head"><text>日期</text><text>UV</text><text>PV</text><text>活跃</text></view><view v-for="day in [...summary.days].reverse()" :key="day.day" class="analytics-daily__row"><text>{{ day.day.slice(5) }}</text><text>{{ number(day.visitors) }}</text><text>{{ number(day.pageViews) }}</text><text>{{ number(day.activeUsers) }}</text></view></view>
        <text class="analytics-note">北京时间。UV 按匿名或登录身份每日去重，同设备切换身份可能重复；活跃用户为已登录的消费者及化妆师。来源显示浏览次数，推广链接使用 source 标签。管理端访问不计入；联系点击表示意向，未核实微信沟通。确认率记录曾获确认的申请。统计故障可能漏记，以实际预约记录为准。</text>
      </template>
    </template>
  </view>
</template>

<style scoped lang="scss">
.analytics { margin: 24rpx 0 36rpx; padding: 0 0 24rpx; border-top: 1rpx solid var(--makeup-border); border-bottom: 1rpx solid var(--makeup-border); }
.analytics-toggle { width: 100%; min-height: 88px; margin: 0; padding: 16px 0; display: flex; align-items: center; justify-content: space-between; text-align: left; background: transparent; color: var(--makeup-primary); }
.analytics-toggle > view { display: flex; flex-direction: column; gap: 6px; }
.analytics-kicker { font-size: 11px; letter-spacing: 2px; line-height: 1.4; }
.analytics-title { color: var(--makeup-text); font-size: 20px; font-weight: 650; line-height: 1.4; }
.analytics-toolbar, .analytics-period { display: flex; align-items: center; gap: 8px; }
.analytics-toolbar { margin-bottom: 16px; justify-content: space-between; }
.analytics-toolbar button { min-height: 44px; margin: 0; padding: 0 14px; border-radius: 8px; line-height: 44px; background: transparent; color: var(--makeup-secondary); font-size: 14px; }
.analytics-period button.active { background: var(--makeup-soft); color: var(--makeup-primary); }
.analytics-toolbar button.analytics-refresh { border: 1px solid var(--makeup-border); color: var(--makeup-primary); }
.analytics-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 16px; margin: 20px 0 28px; }
.analytics-metrics > view, .analytics-funnel__items > view { display: flex; flex-direction: column; gap: 7px; }
.analytics-metrics > view > text:first-child { color: var(--makeup-text); font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
.analytics-metrics > view > text:last-child, .analytics-funnel__items > view > text:last-child { font-size: 13px; color: var(--makeup-secondary); }
.analytics-subtitle { display: block; margin-bottom: 16px; font-size: 16px; font-weight: 600; }
.analytics-funnel { border-top: 1px solid var(--makeup-border); padding-top: 20px; }
.analytics-funnel__items { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 16px; }
.analytics-funnel__items > view > text:first-child { font-size: 22px; font-weight: 600; color: var(--makeup-primary); font-variant-numeric: tabular-nums; }
.analytics-note { display: block; margin: 12px 0; color: var(--makeup-secondary); font-size: 12px; line-height: 1.7; }
.analytics-fulfillment
{
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--makeup-border);
}
.analytics-fulfillment__items
{
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.analytics-fulfillment__items > view
{
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.analytics-fulfillment__items > view > text:first-child
{
  color: var(--makeup-primary);
  font-size: 22px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.analytics-fulfillment__items > view > text:last-child
{
  color: var(--makeup-secondary);
  font-size: 13px;
}
.analytics-sources { margin-top: 24px; }
.analytics-source { display: grid; grid-template-columns: 66px minmax(0, 1fr) 48px; align-items: center; gap: 10px; min-height: 36px; font-size: 13px; }
.analytics-source > text:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.analytics-source__track { height: 6px; background: var(--makeup-soft); border-radius: 3px; overflow: hidden; }
.analytics-source__track > view { height: 100%; background: var(--makeup-primary); border-radius: 3px; }
.analytics-daily-toggle { width: 100%; min-height: 48px; margin: 16px 0; padding: 0; display: flex; align-items: center; justify-content: space-between; background: transparent; font-size: 14px; color: var(--makeup-primary); }
.analytics-daily__row { min-height: 36px; display: grid; grid-template-columns: 1.3fr repeat(3, 1fr); align-items: center; border-bottom: 1px solid var(--makeup-border); font-size: 13px; font-variant-numeric: tabular-nums; }
.analytics-daily__row > text:not(:first-child) { text-align: right; }
.analytics-daily__head { color: var(--makeup-secondary); }
@media (min-width: 700px) { .analytics-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>

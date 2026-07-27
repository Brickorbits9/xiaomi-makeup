<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@/lib/api'

interface Overview { users: number; pendingCertifications: number; pendingArtworks: number; pendingReports: number; frozenUsers: number }
const data = ref<Overview>({ users: 0, pendingCertifications: 0, pendingArtworks: 0, pendingReports: 0, frozenUsers: 0 })
const loading = ref(true)
const cards = [
  { key: 'users', label: '注册用户', note: '当前有效账号', path: '/users' },
  { key: 'pendingCertifications', label: '待审认证', note: '需要核验身份材料', path: '/certifications' },
  { key: 'pendingArtworks', label: '待审作品', note: '等待内容审核', path: '/artworks' },
  { key: 'pendingReports', label: '待处理举报', note: '优先处理高风险内容', path: '/moderation' },
] as const
onMounted(async () => { try { data.value = await api({ url: '/admin/overview' }) } catch (error) { ElMessage.error(error instanceof Error ? error.message : '加载失败') } finally { loading.value = false } })
</script>

<template>
  <section v-loading="loading">
    <div class="page-intro"><div><h2>今日管理概览</h2><p>待办事项与平台账号状态会从统一 API 实时汇总。</p></div><el-tag effect="plain" type="warning">{{ data.frozenUsers }} 个冻结账号</el-tag></div>
    <div class="metric-grid"><RouterLink v-for="card in cards" :key="card.key" :to="card.path" class="metric-card"><span>{{ card.label }}</span><strong>{{ data[card.key] }}</strong><small>{{ card.note }}</small><i>VIEW →</i></RouterLink></div>
    <div class="dashboard-grid"><div class="panel guide"><span class="eyebrow">MVP WORKFLOW</span><h3>平台管理流程</h3><ol><li><span>01</span><div><strong>身份核验</strong><p>核对实名、职业证明与代表作品，审核通过后自动升级为化妆师。</p></div></li><li><span>02</span><div><strong>作品审核</strong><p>检查图片、描述、服务类型与价格，控制内容进入用户端。</p></div></li><li><span>03</span><div><strong>举报处置</strong><p>删除或恢复违规内容，处理举报，并通过日志留存管理员操作。</p></div></li></ol></div><div class="panel boundary"><span class="eyebrow">SYSTEM BOUNDARY</span><h3>MVP 能力边界</h3><p>当前版本专注注册、认证、作品与治理闭环。</p><ul><li>AI 审核：未启用</li><li>微信支付：未接入</li><li>订单系统：预留扩展接口</li><li>管理员密码：服务端配置</li></ul></div></div>
  </section>
</template>

<style scoped lang="scss">
.metric-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }.metric-card { min-height: 174px; padding: 23px; position: relative; border: 1px solid var(--aphro-line); background: var(--aphro-paper); color: inherit; text-decoration: none; transition: .2s; }.metric-card:hover { border-color: var(--aphro-gold); transform: translateY(-2px); }.metric-card > span { color: var(--aphro-muted); font-size: 13px; }.metric-card strong { display: block; margin-top: 19px; font-family: Georgia, serif; font-size: 44px; font-weight: 400; }.metric-card small { display: block; margin-top: 4px; color: #9b958b; }.metric-card i { position: absolute; right: 20px; bottom: 20px; color: var(--aphro-gold); font-family: Georgia, serif; font-size: 9px; font-style: normal; letter-spacing: .14em; }
.dashboard-grid { margin-top: 20px; display: grid; grid-template-columns: 1.6fr 1fr; gap: 20px; }.panel h3 { margin: 12px 0 22px; font-family: "Songti SC", serif; font-size: 21px; font-weight: 500; }.guide ol { margin: 0; padding: 0; list-style: none; }.guide li { padding: 18px 0; display: flex; gap: 22px; border-top: 1px solid var(--aphro-line); }.guide li > span { color: var(--aphro-gold); font-family: Georgia, serif; font-size: 18px; }.guide strong { font-size: 14px; }.guide p, .boundary p, .boundary li { color: var(--aphro-muted); font-size: 12px; line-height: 1.7; }.guide p { margin: 5px 0 0; }.boundary { background: #292824; color: #eee8de; }.boundary p { color: #aaa49a; }.boundary ul { margin: 25px 0 0; padding: 0; list-style: none; }.boundary li { padding: 13px 0; border-top: 1px solid rgba(255,255,255,.1); color: #c1bbb0; }
</style>

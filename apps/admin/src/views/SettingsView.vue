<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@/lib/api'
import { dateTime } from '@/lib/format'

interface Setting { id:string; key:string; value:string|number|boolean; description:string; updatedTime:string }
const loading=ref(false),settings=ref<Setting[]>([])
async function load(){loading.value=true;try{settings.value=await api({url:'/admin/settings'})}catch(error){ElMessage.error(error instanceof Error?error.message:'加载失败')}finally{loading.value=false}}
async function save(item:Setting){try{const updated=await api<Setting>({method:'PATCH',url:`/admin/settings/${encodeURIComponent(item.key)}`,data:{value:item.value,description:item.description}});Object.assign(item,updated);ElMessage.success('设置已保存')}catch(error){ElMessage.error(error instanceof Error?error.message:'保存失败')}}
onMounted(load)
</script>

<template><section><div class="page-intro"><div><h2>系统设置</h2><p>管理 MVP 功能开关；敏感密钥仍只允许通过服务端环境变量配置。</p></div></div><div class="settings-grid" v-loading="loading"><div v-for="item in settings" :key="item.key" class="panel setting-card"><span class="eyebrow">{{item.key}}</span><h3>{{item.description}}</h3><el-switch v-if="typeof item.value==='boolean'" v-model="item.value" active-text="开启" inactive-text="关闭"/><el-input-number v-else-if="typeof item.value==='number'" v-model="item.value"/><el-input v-else v-model="item.value"/><div class="setting-foot"><small>最后更新 {{dateTime(item.updatedTime)}}</small><el-button type="primary" @click="save(item)">保存</el-button></div></div></div><div class="security-note"><strong>安全边界</strong><p>微信 AppSecret、JWT 密钥、管理员密码和数据库地址不会在此页面展示或修改，避免敏感信息进入浏览器。</p></div></section></template>

<style scoped>.settings-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}.setting-card h3{margin:12px 0 24px;font-family:"Songti SC",serif;font-size:18px;font-weight:500}.setting-foot{margin-top:28px;padding-top:18px;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--aphro-line)}.setting-foot small{color:var(--aphro-muted)}.security-note{margin-top:22px;padding:22px 25px;border-left:3px solid var(--aphro-gold);background:rgba(183,154,100,.1)}.security-note strong{font-family:"Songti SC",serif}.security-note p{margin:8px 0 0;color:var(--aphro-muted);font-size:12px}</style>

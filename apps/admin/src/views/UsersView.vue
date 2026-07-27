<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/lib/api'
import { accountLabel, dateTime, roleLabel } from '@/lib/format'
import type { PageResult, UserRecord } from '@/lib/types'

const loading = ref(false)
const rows = ref<UserRecord[]>([])
const total = ref(0)
const query = reactive({ page: 1, pageSize: 20, search: '', role: '', status: '' })
const drawer = ref(false)
const detail = ref<Record<string, unknown> | null>(null)

async function load() { loading.value = true; try { const data = await api<PageResult<UserRecord>>({ url: '/admin/users', params: query }); rows.value = data.items; total.value = data.total } catch (error) { ElMessage.error(error instanceof Error ? error.message : '加载失败') } finally { loading.value = false } }
async function view(user: UserRecord) { detail.value = await api({ url: `/admin/users/${user.id}` }); drawer.value = true }
async function changeStatus(user: UserRecord, status: 'NORMAL' | 'FROZEN') { try { const { value } = await ElMessageBox.prompt(status === 'FROZEN' ? '请填写冻结原因' : '请填写恢复说明', status === 'FROZEN' ? '冻结账号' : '恢复账号', { inputValidator: (v) => v.trim().length >= 2 || '至少输入 2 个字' }); await api({ method: 'PATCH', url: `/admin/users/${user.id}/status`, data: { status, reason: value } }); ElMessage.success(status === 'FROZEN' ? '账号已冻结' : '账号已恢复'); await load() } catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '操作失败') } }
async function deactivate(user: UserRecord) { try { const { value } = await ElMessageBox.prompt('注销后用户不能登录，数据仍保留供审计。请填写原因。', '注销账号', { confirmButtonText: '确认注销', inputValidator: (v) => v.trim().length >= 2 || '至少输入 2 个字' }); await api({ method: 'DELETE', url: `/admin/users/${user.id}`, data: { reason: value } }); ElMessage.success('账号已注销'); await load() } catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '操作失败') } }
onMounted(load)
</script>

<template>
  <section><div class="page-intro"><div><h2>注册用户</h2><p>查看身份、账号状态，并执行冻结、恢复与软注销。</p></div></div><div class="panel"><div class="filters"><el-input v-model="query.search" clearable placeholder="搜索昵称、手机号或 OpenID" style="width:300px" @keyup.enter="query.page=1;load()"/><el-select v-model="query.role" clearable placeholder="全部身份" style="width:150px"><el-option label="普通用户" value="CONSUMER"/><el-option label="化妆师" value="ARTIST"/></el-select><el-select v-model="query.status" clearable placeholder="全部状态" style="width:150px"><el-option label="正常" value="NORMAL"/><el-option label="冻结" value="FROZEN"/><el-option label="注销" value="DEACTIVATED"/></el-select><el-button type="primary" @click="query.page=1;load()">查询</el-button><el-button @click="query.search='';query.role='';query.status='';query.page=1;load()">重置</el-button></div>
    <el-table v-loading="loading" :data="rows"><el-table-column label="用户" min-width="190"><template #default="{row}"><div class="person-cell"><img v-if="row.avatar" :src="row.avatar" class="avatar"/><span v-else class="avatar-fallback">{{ row.nickname.slice(0,1) }}</span><div><strong>{{ row.nickname }}</strong><small>{{ row.phone || '未绑定手机号' }}</small></div></div></template></el-table-column><el-table-column label="身份" width="110"><template #default="{row}">{{ roleLabel[row.role] }}</template></el-table-column><el-table-column label="注册时间" width="180"><template #default="{row}">{{ dateTime(row.createdTime) }}</template></el-table-column><el-table-column label="状态" width="100"><template #default="{row}"><el-tag :type="row.status==='NORMAL'?'success':row.status==='FROZEN'?'warning':'info'" effect="plain">{{ accountLabel[row.status] }}</el-tag></template></el-table-column><el-table-column label="操作" width="285" fixed="right"><template #default="{row}"><el-button link @click="view(row)">详情</el-button><el-button v-if="row.status==='NORMAL'" link type="warning" @click="changeStatus(row,'FROZEN')">冻结</el-button><el-button v-if="row.status==='FROZEN'" link type="success" @click="changeStatus(row,'NORMAL')">恢复</el-button><el-button v-if="row.status!=='DEACTIVATED'" link type="danger" @click="deactivate(row)">注销</el-button></template></el-table-column></el-table><div class="pagination"><el-pagination v-model:current-page="query.page" :page-size="query.pageSize" :total="total" layout="total, prev, pager, next" @current-change="load"/></div></div>
    <el-drawer v-model="drawer" title="用户详情" size="500px"><pre class="detail-json">{{ JSON.stringify(detail, null, 2) }}</pre></el-drawer>
  </section>
</template>

<style scoped>.detail-json{padding:18px;overflow:auto;background:#f3efe8;color:#4a4741;font-size:12px;line-height:1.7;white-space:pre-wrap}</style>

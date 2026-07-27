<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/lib/api'
import { adminSession } from '@/lib/auth'

const router = useRouter()
const route = useRoute()
const loading = ref(false)
const form = reactive({ username: 'admin', password: '' })

async function login() {
  if (!form.password) return ElMessage.warning('请输入后台密码')
  loading.value = true
  try {
    const result = await api<{ token: string }>({ method: 'POST', url: '/admin/auth/login', data: form })
    adminSession.save(result.token)
    ElMessage.success('登录成功')
    await router.replace(typeof route.query.redirect === 'string' ? route.query.redirect : '/')
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '登录失败') }
  finally { loading.value = false }
}
</script>

<template>
  <main class="login-page">
    <section class="login-art"><div class="art-lines"></div><div class="login-brand"><span>APHRO</span><h1>让每一次审核，<br>守住作品与信任。</h1><p>Beauty appointment platform · Guangzhou</p></div></section>
    <section class="login-panel"><div class="login-form"><span class="eyebrow">ADMIN DASHBOARD</span><h2>管理后台登录</h2><p>请输入已由服务端创建的管理员账号。</p><el-form label-position="top" @submit.prevent="login"><el-form-item label="管理员账号"><el-input v-model="form.username" size="large" autocomplete="username" /></el-form-item><el-form-item label="密码"><el-input v-model="form.password" type="password" size="large" show-password autocomplete="current-password" @keyup.enter="login" /></el-form-item><el-button type="primary" size="large" :loading="loading" class="login-button" @click="login">进入管理后台</el-button></el-form><small>密码由环境变量配置并以哈希保存，仓库中没有默认明文密码。</small></div></section>
  </main>
</template>

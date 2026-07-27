<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { adminSession } from '@/lib/auth'

const route = useRoute()
const router = useRouter()
const title = computed(() => String(route.meta.title || '管理后台'))
const menus = [
  { path: '/', label: '数据概览', mark: 'OV' },
  { path: '/users', label: '用户管理', mark: 'US' },
  { path: '/certifications', label: '认证审核', mark: 'ID' },
  { path: '/artworks', label: '作品审核', mark: 'AR' },
  { path: '/moderation', label: '违规管理', mark: 'MO' },
  { path: '/settings', label: '系统设置', mark: 'ST' },
]
function logout() { adminSession.clear(); void router.replace('/login') }
</script>

<template>
  <div class="admin-shell">
    <aside class="sidebar">
      <div class="brand"><span>APHRO</span><strong>管理后台</strong><small>BEAUTY CURATION</small></div>
      <nav>
        <RouterLink v-for="item in menus" :key="item.path" :to="item.path" class="nav-item">
          <span class="nav-mark">{{ item.mark }}</span><span>{{ item.label }}</span>
        </RouterLink>
      </nav>
      <div class="sidebar-foot"><span>ADMIN SESSION</span><button @click="logout">安全退出</button></div>
    </aside>
    <main class="workspace">
      <header class="topbar"><div><span class="eyebrow">APHRO MANAGEMENT</span><h1>{{ title }}</h1></div><div class="admin-chip"><span>A</span><div><strong>admin</strong><small>平台管理员</small></div></div></header>
      <div class="content-area"><RouterView /></div>
    </main>
  </div>
</template>

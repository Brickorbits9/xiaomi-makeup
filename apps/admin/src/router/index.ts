import { createRouter, createWebHistory } from 'vue-router'
import { adminSession } from '@/lib/auth'
import AdminLayout from '@/layouts/AdminLayout.vue'
import LoginView from '@/views/LoginView.vue'

const router = createRouter({
  history: createWebHistory('/admin/'),
  routes: [
    { path: '/login', name: 'login', component: LoginView, meta: { public: true } },
    {
      path: '/', component: AdminLayout, children: [
        { path: '', name: 'dashboard', component: () => import('@/views/DashboardView.vue'), meta: { title: '数据概览' } },
        { path: 'users', name: 'users', component: () => import('@/views/UsersView.vue'), meta: { title: '用户管理' } },
        { path: 'certifications', name: 'certifications', component: () => import('@/views/CertificationsView.vue'), meta: { title: '认证审核' } },
        { path: 'artworks', name: 'artworks', component: () => import('@/views/ArtworksView.vue'), meta: { title: '作品审核' } },
        { path: 'moderation', name: 'moderation', component: () => import('@/views/ModerationView.vue'), meta: { title: '违规管理' } },
        { path: 'settings', name: 'settings', component: () => import('@/views/SettingsView.vue'), meta: { title: '系统设置' } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  document.title = `${String(to.meta.title || '管理后台')} · Aphro`
  if (!to.meta.public && !adminSession.token) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.name === 'login' && adminSession.token) return { name: 'dashboard' }
})

export default router

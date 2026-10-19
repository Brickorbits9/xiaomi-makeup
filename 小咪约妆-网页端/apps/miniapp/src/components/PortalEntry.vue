<script setup lang="ts">
import { UserRole } from '@makeup-tool/contracts'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { requestLogin, requireRegisteredAction } from '@/utils/authAccess'
const store = useMakeupToolStore()
withDefaults(defineProps<{ active?: 'consumer' | 'artist' | 'admin' }>(), { active: 'consumer' })
function consumer() {
  if (!requireRegisteredAction()) return
  if (store.sessionRole !== UserRole.CONSUMER) { requestLogin({ intent: 'consumer' }); return }
  store.setPortalRole('consumer'); uni.switchTab({ url: '/pages/home/index' })
}
function artist() {
  if (!requireRegisteredAction({ intent: 'artist' })) return
  if (store.sessionRole !== UserRole.PUBLISHER) { requestLogin({ intent: 'artist' }); return }
  navigate('/pages/workspace/index')
}
</script>
<template><view class="portal-entry"><template v-if="store.sessionRole !== UserRole.ADMIN"><button :class="{ active: active === 'consumer' }" @tap="consumer">消费者端</button><button :class="{ active: active === 'artist' }" @tap="artist">化妆师端</button></template><button v-if="store.registered && store.sessionRole === UserRole.ADMIN" :class="{ active: active === 'admin' }" @tap="navigate('/pages/admin/operations')">管理团队端</button></view></template>
<style scoped lang="scss">
.portal-entry { display: flex; flex-wrap: wrap; gap: 8rpx; margin: 16rpx 0 24rpx; padding: 0; border-bottom: 1px solid var(--makeup-border); border-radius: 0; background: transparent; }
.portal-entry button { flex: 1; min-width: 150rpx; min-height: 76rpx; margin: 0; padding: 10rpx 14rpx; border-radius: 16rpx; background: transparent; color: var(--makeup-secondary); font-size: 13px; }
.portal-entry button.active { background: var(--makeup-soft); color: var(--makeup-primary); font-weight: 750; }
</style>

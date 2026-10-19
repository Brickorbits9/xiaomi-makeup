<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { runtimeConfig } from '@/services/api'
import { installAuthNavigationInterceptors } from '@/utils/authAccess'
// #ifdef H5
import { installH5Accessibility } from '@/utils/uiAccessibility'
import { startWebAnalytics } from '@/services/analytics'
// #endif

onLaunch(() => {
  // #ifdef H5
  installH5Accessibility()
  startWebAnalytics()
  // #endif
  // #ifdef MP-WEIXIN
  if (runtimeConfig.isCloud && runtimeConfig.cloudEnvId && typeof wx !== 'undefined' && wx.cloud) wx.cloud.init({ env: runtimeConfig.cloudEnvId, traceUser: false })
  // #endif
  const store = useMakeupToolStore()
  store.hydrate()
  installAuthNavigationInterceptors()
  void store.restoreSession()
  void store.loadPublicCatalog()
})
</script>

<style lang="scss">
page { background: var(--makeup-bg); color: var(--makeup-text); }
/* #ifdef H5 */
// All pages use custom navigation; skip uni's hidden CDN navigation-shadow preload.
body::after { animation: none !important; }
/* #endif */
</style>

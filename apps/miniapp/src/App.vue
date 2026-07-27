<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { useAphroStore } from '@/stores/aphro'
import { runtimeConfig } from '@/services/api'

onLaunch(() => {
  if (runtimeConfig.isCloud) wx.cloud.init({ env: runtimeConfig.cloudEnvId, traceUser: true })
  useAphroStore().hydrate()
})
</script>

<style lang="scss">
page {
  background: var(--aphro-ivory);
  color: var(--aphro-graphite);
}
</style>

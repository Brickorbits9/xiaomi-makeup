import { onBeforeUnmount, watch } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { createPrivatePageLoader, type PrivatePageLoaderOptions } from './privatePageLoader'

interface Options extends PrivatePageLoaderOptions { readyKey: () => string }

export function usePrivatePageLoad(options: Options) {
  const loader = createPrivatePageLoader(options)
  const stopWatch = watch(options.readyKey, loader.setReadyKey, { immediate: true })
  onShow(() => loader.setVisible(true))
  onHide(() => loader.setVisible(false))
  const dispose = () => { stopWatch(); loader.dispose() }
  onUnload(dispose)
  onBeforeUnmount(dispose)
  return loader.reload
}

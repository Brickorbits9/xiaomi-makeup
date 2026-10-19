import { onBeforeUnmount } from 'vue'
import { onHide, onUnload } from '@dcloudio/uni-app'
import { createConfirmedAction } from './confirmedAction'

export function useConfirmedAction(session: Parameters<typeof createConfirmedAction>[0]) {
  const controller = createConfirmedAction(session)
  onHide(controller.invalidate)
  onUnload(controller.invalidate)
  onBeforeUnmount(controller.invalidate)
  return controller.run
}

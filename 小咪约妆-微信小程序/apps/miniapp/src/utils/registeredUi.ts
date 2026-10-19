import { requireRegisteredAction } from './authAccess'

/** Guard before any local state change, native permission prompt or business action. */
export function registeredUiAction(action: (...args: any[]) => unknown, ...args: any[]) {
  if (requireRegisteredAction()) return action(...args)
}

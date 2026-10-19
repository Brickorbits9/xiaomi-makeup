import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installH5AssetRecovery, isH5AssetUpdateError } from './h5AssetRecovery'

let target: Window, stop: (() => void) | undefined
const modal = vi.fn(), reload = vi.fn()
function dispatch(type: string, key: string, value: unknown) {
  const event = new Event(type, { cancelable: true }); Object.defineProperty(event, key, { value })
  target.dispatchEvent(event); return event
}
beforeEach(() => { modal.mockReset(); reload.mockReset(); target = Object.assign(new EventTarget(), { location: { reload } }) as unknown as Window; vi.stubGlobal('uni', { showModal: modal }) })
afterEach(() => { stop?.(); stop = undefined; vi.unstubAllGlobals() })

describe('H5 release asset recovery', () => {
  it('recognizes missing hashed CSS and JS bundles, including browser import errors', () => {
    expect(isH5AssetUpdateError(new Error('Unable to preload CSS for /assets/operations-old123.css'))).toBe(true)
    expect(isH5AssetUpdateError(new TypeError('Failed to fetch dynamically imported module: https://example.com/assets/operations-old123.js'))).toBe(true)
    expect(isH5AssetUpdateError(new TypeError('error loading dynamically imported module: https://example.com/assets/index-old123.mjs?v=1'))).toBe(true)
    expect(isH5AssetUpdateError(new TypeError('Importing a module script failed.'))).toBe(true)
  })
  it('never labels an ordinary API, image or external stylesheet failure as a release update', () => {
    for (const value of ['Failed to fetch', 'Network Error', 'request:fail timeout', 'Unable to preload CSS for https://cdn.example.com/font.css', 'Failed to fetch dynamically imported module: /api/bookings', '图片暂不可访问']) expect(isH5AssetUpdateError(new Error(value))).toBe(false)
    stop = installH5AssetRecovery(target)
    expect(dispatch('unhandledrejection', 'reason', new Error('Failed to fetch')).defaultPrevented).toBe(false)
    expect(modal).not.toHaveBeenCalled()
  })
  it('prevents the generic router error, explains unsaved content and does not refresh without confirmation', () => {
    stop = installH5AssetRecovery(target)
    expect(dispatch('vite:preloadError', 'payload', new Error('Unable to preload CSS for /assets/operations-old.css')).defaultPrevented).toBe(true)
    expect(modal).toHaveBeenCalledOnce()
    const options = modal.mock.calls[0]![0]
    expect(options).toMatchObject({ title: '页面已更新', confirmText: '刷新页面' }); expect(options.content).toContain('未提交')
    expect(reload).not.toHaveBeenCalled(); options.success({ confirm: false }); expect(reload).not.toHaveBeenCalled()
  })
  it('prompts at most once for simultaneous CSS and import failures and reloads only once after confirmation', () => {
    stop = installH5AssetRecovery(target); expect(installH5AssetRecovery(target)).toBe(stop)
    dispatch('vite:preloadError', 'payload', new Error('Unable to preload CSS for /assets/operations-old.css'))
    expect(dispatch('unhandledrejection', 'reason', new Error('Failed to fetch dynamically imported module: /assets/operations-old.js')).defaultPrevented).toBe(true)
    expect(modal).toHaveBeenCalledOnce()
    const options = modal.mock.calls[0]![0]; options.success({ confirm: true }); options.success({ confirm: true })
    expect(reload).toHaveBeenCalledOnce()
  })
  it('removes listeners on cleanup', () => {
    stop = installH5AssetRecovery(target); stop()
    dispatch('vite:preloadError', 'payload', new Error('Unable to preload CSS for /assets/operations-old.css'))
    expect(modal).not.toHaveBeenCalled()
  })
})

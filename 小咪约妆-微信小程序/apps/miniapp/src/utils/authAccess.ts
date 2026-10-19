export type LoginIntent = 'consumer' | 'artist'
export interface LoginOptions { intent?: LoginIntent; returnTo?: string }
export interface AuthAccessSnapshot { registered: boolean; role: string }

const TAB_PAGES = new Set(['/pages/home/index', '/pages/works/index', '/pages/publish/index', '/pages/profile/index'])
const PUBLIC_PAGES = new Set([...TAB_PAGES, '/pages/account/login', '/pages/account/phone', '/pages/legal/index', '/pages/campus/index'])
let snapshot: () => AuthAccessSnapshot = () => ({ registered: false, role: 'CONSUMER' })
let promptOpen = false
let loginNavigationPending = false
let interceptorsInstalled = false

/** The store supplies live state; no cached guest flag survives login or logout. */
export function configureAuthAccess(provider: () => AuthAccessSnapshot) { snapshot = provider }
export function isRegistered(): boolean { return snapshot().registered }
export function isGuestAccessiblePage(url: string): boolean { return PUBLIC_PAGES.has(url.split('?')[0] || '') }

function safeReturnTo(value?: string): string {
  if (!value || !/^\/pages\/[a-zA-Z0-9_/-]+(?:\?[^#]*)?$/.test(value)) return ''
  const path = value.split('?')[0] || ''
  if (/^\/pages\/(admin|workspace|publisher|account)\//.test(path) || path === '/pages/publish/index') return ''
  return value
}

/** Direct entry used by My > Login. Functional controls call the guarded variant. */
export function requestLogin(options: LoginOptions = {}) {
  if (loginNavigationPending) return
  loginNavigationPending = true
  const query = [`intent=${options.intent === 'artist' ? 'artist' : 'consumer'}`]
  const returnTo = safeReturnTo(options.returnTo)
  if (returnTo) query.push(`returnTo=${encodeURIComponent(returnTo)}`)
  const url = `/pages/account/login?${query.join('&')}`
  let redirecting = false
  return uni.navigateTo({
    url,
    fail: () => {
      // At the native page-stack limit, replace the current page instead.
      redirecting = true
      uni.redirectTo({ url, complete: () => { loginNavigationPending = false } })
    },
    complete: () => { if (!redirecting) loginNavigationPending = false },
  })
}

export function requireRegisteredAction(options: LoginOptions = {}): boolean {
  if (isRegistered()) return true
  if (promptOpen) return false
  promptOpen = true
  uni.showModal({
    title: '必须先注册才能使用',
    content: '选择客户端并完成身份验证，即可使用全部功能。',
    confirmText: '去注册',
    cancelText: '继续浏览',
    success: (result) => { promptOpen = false; if (result.confirm) requestLogin(options) },
    fail: () => { promptOpen = false },
  })
  return false
}

/** Role comes only from the authenticated service response, never from a phone input. */
export function completeLogin(returnTo?: string): boolean {
  const current = snapshot()
  if (!current.registered) return false
  promptOpen = false
  if (current.role === 'ADMIN') { uni.redirectTo({ url: '/pages/admin/operations' }); return true }
  if (current.role === 'PUBLISHER') { uni.redirectTo({ url: '/pages/workspace/index' }); return true }
  const destination = safeReturnTo(returnTo) || '/pages/home/index'
  if (TAB_PAGES.has(destination.split('?')[0] || '')) uni.switchTab({ url: destination.split('?')[0]! })
  else uni.redirectTo({ url: destination })
  return true
}

/** Covers direct uni navigation in addition to the shared navigation helpers. */
export function installAuthNavigationInterceptors() {
  if (interceptorsInstalled) return
  for (const name of ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab']) {
    uni.addInterceptor(name, {
      invoke: (options: { url?: string }) => {
        const url = options.url || ''
        if (isGuestAccessiblePage(url) || isRegistered()) return true
        return requireRegisteredAction({ returnTo: url, ...(/^\/pages\/(workspace|publisher)\//.test(url) ? { intent: 'artist' as const } : {}) })
      },
    })
  }
  interceptorsInstalled = true
}

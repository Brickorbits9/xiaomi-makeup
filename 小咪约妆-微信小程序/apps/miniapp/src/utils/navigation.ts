import { isGuestAccessiblePage, requireRegisteredAction } from './authAccess'

export function navigate(path: string, params: Record<string, string | number | undefined> = {}) {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')
  const url = query ? `${path}?${query}` : path
  if (!isGuestAccessiblePage(url) && !requireRegisteredAction({ returnTo: url, ...(/^\/pages\/(workspace|publisher)\//.test(path) ? { intent: 'artist' as const } : {}) })) return
  return uni.navigateTo({ url })
}

export function switchTab(path: string) {
  return uni.switchTab({ url: path })
}

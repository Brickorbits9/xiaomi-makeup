/** Recognize deployed bundle failures only; an API/network failure stays in its own retry flow. */
export function isH5AssetUpdateError(value: unknown): boolean {
  const message = value instanceof Error ? value.message : typeof value === 'string' ? value : ''
  if (/^Importing a module script failed\.?$/i.test(message.trim())) return true
  return /(?:Unable to preload CSS|Failed to fetch dynamically imported module|error loading dynamically imported module)/i.test(message)
    && /\/assets\/[^\s"'<>]+\.(?:css|m?js)(?:[?#][^\s"'<>]*)?(?:\s|$|["'])/i.test(message)
}

let installed: { target: Window; stop: () => void } | undefined
/** Ask before refreshing so a release update never silently discards an unsaved form. */
export function installH5AssetRecovery(target: Window = window): () => void {
  if (installed?.target === target) return installed.stop
  let prompted = false
  let refreshed = false
  const handle = (cause: unknown, event: Event) => {
    if (!isH5AssetUpdateError(cause)) return
    // Vite otherwise forwards this missing asset to the router's generic timeout page.
    event.preventDefault()
    if (prompted) return
    prompted = true
    uni.showModal({
      title: '页面已更新',
      content: '当前页面的旧版资源已更新，请刷新后继续。未提交的表单内容可能丢失，请先复制或记录，再点击刷新。已保存的资料和预约不会因刷新丢失。',
      confirmText: '刷新页面', cancelText: '暂不刷新', confirmColor: '#AA566F', cancelColor: '#76666B',
      success: ({ confirm }) => { if (confirm && !refreshed) { refreshed = true; target.location.reload() } },
    })
  }
  const preload = (event: Event) => handle((event as Event & { payload?: unknown }).payload, event)
  const rejection = (event: Event) => handle((event as PromiseRejectionEvent).reason, event)
  target.addEventListener('vite:preloadError', preload)
  target.addEventListener('unhandledrejection', rejection)
  const stop = () => {
    target.removeEventListener('vite:preloadError', preload)
    target.removeEventListener('unhandledrejection', rejection)
    if (installed?.target === target) installed = undefined
  }
  installed = { target, stop }
  return stop
}

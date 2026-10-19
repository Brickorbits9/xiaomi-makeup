export interface PrivatePageLoaderOptions {
  load: (silent: boolean, isCurrent: () => boolean) => Promise<void>
  onReady?: () => void
  refreshMs?: number
  canRefresh?: () => boolean
}

/** Tracks page visibility separately from asynchronous account readiness. */
export function createPrivatePageLoader(options: PrivatePageLoaderOptions) {
  let visible = false
  let readyKey = ''
  let disposed = false
  let revision = 0
  let queued = false
  let inFlight: Promise<void> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  const active = () => visible && Boolean(readyKey) && !disposed
  function stopRefresh() {
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
  }
  function launch(silent = false) { void reload(silent).catch(() => {}) }
  function reload(silent = false): Promise<void> {
    if (!active()) return Promise.resolve()
    if (inFlight) return inFlight
    const startedAt = revision
    const isCurrent = () => active() && revision === startedAt
    inFlight = Promise.resolve().then(async () => {
      if (isCurrent()) await options.load(silent, isCurrent)
    }).finally(() => {
      inFlight = undefined
      if (queued && active()) { queued = false; launch() }
    })
    return inFlight
  }
  function synchronize() {
    stopRefresh()
    queued = false
    if (!active()) return
    options.onReady?.()
    // A restored account or a returned page needs fresh data once an older load settles.
    if (inFlight) queued = true
    else launch()
    if (options.refreshMs) timer = setInterval(() => {
      if (active() && !inFlight && (options.canRefresh?.() ?? true)) launch(true)
    }, options.refreshMs)
  }
  function setVisible(value: boolean) {
    if (disposed || visible === value) return
    visible = value
    revision += 1
    synchronize()
  }
  function setReadyKey(value: string) {
    if (disposed || readyKey === value) return
    readyKey = value
    revision += 1
    synchronize()
  }
  function dispose() {
    disposed = true
    visible = false
    queued = false
    revision += 1
    stopRefresh()
  }
  return { setVisible, setReadyKey, reload, dispose }
}

/** Wait for every sibling request before releasing the page's load lock. */
export async function waitForPrivateLoads(requests: Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(requests)
  const failed = results.find((item): item is PromiseRejectedResult => item.status === 'rejected')
  if (failed) throw failed.reason
}

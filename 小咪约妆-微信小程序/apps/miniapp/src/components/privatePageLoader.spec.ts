import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { createPrivatePageLoader, waitForPrivateLoads } from './privatePageLoader'
import { usePrivatePageLoad } from './usePrivatePageLoad'

const lifecycle = vi.hoisted(() => ({
  show: [] as Array<() => void>,
  hide: [] as Array<() => void>,
  unload: [] as Array<() => void>,
  unmount: [] as Array<() => void>,
}))
vi.mock('@dcloudio/uni-app', () => ({
  onShow: (callback: () => void) => lifecycle.show.push(callback),
  onHide: (callback: () => void) => lifecycle.hide.push(callback),
  onUnload: (callback: () => void) => lifecycle.unload.push(callback),
}))
vi.mock('vue', async () => ({
  ...await vi.importActual<typeof import('vue')>('vue'),
  onBeforeUnmount: (callback: () => void) => lifecycle.unmount.push(callback),
}))

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function flushLoads() {
  await vi.advanceTimersByTimeAsync(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.values(lifecycle).forEach((callbacks) => { callbacks.length = 0 })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('private page loading lifecycle', () => {
  it('waits for delayed account restoration and phone readiness while already visible', async () => {
    const load = vi.fn().mockResolvedValue(undefined)
    const onReady = vi.fn()
    const page = createPrivatePageLoader({ load, onReady, refreshMs: 10_000 })

    page.setVisible(true)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).not.toHaveBeenCalled()
    expect(onReady).not.toHaveBeenCalled()

    // An account without its required phone still maps to an empty readiness key.
    page.setReadyKey('')
    await page.reload()
    expect(load).not.toHaveBeenCalled()

    page.setReadyKey('consumer:restored-account:phone-bound')
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(1)
    expect(load.mock.calls[0]?.[0]).toBe(false)
    expect(load.mock.calls[0]?.[1]()).toBe(true)
    expect(onReady).toHaveBeenCalledTimes(1)

    page.setVisible(true)
    page.setReadyKey('consumer:restored-account:phone-bound')
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(1)
    expect(onReady).toHaveBeenCalledTimes(1)
    page.dispose()
  })

  it('keeps background account changes idle and loads the latest account on return', async () => {
    const load = vi.fn().mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setReadyKey('account-b')
    await page.reload()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).not.toHaveBeenCalled()

    page.setVisible(true)
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(1)
    page.setVisible(false)
    page.setReadyKey('account-c')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)

    page.setVisible(true)
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(false)
    page.dispose()
  })

  it('refreshes silently only when visible, ready, and allowed to refresh', async () => {
    let canRefresh = false
    const load = vi.fn().mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000, canRefresh: () => canRefresh })
    page.setReadyKey('account-a')
    page.setVisible(true)
    await flushLoads()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(load).toHaveBeenCalledTimes(1)

    canRefresh = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(true)

    page.setVisible(false)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(2)
    page.setVisible(true)
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(3)
    page.setReadyKey('')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(3)
    page.dispose()
  })

  it('shares a slow request with retries and skips timer ticks for at least thirty seconds', async () => {
    const slow = deferred()
    const load = vi.fn().mockImplementationOnce(() => slow.promise).mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()

    await vi.advanceTimersByTimeAsync(30_000)
    expect(page.reload()).toBe(pending)
    expect(page.reload(true)).toBe(pending)
    expect(load).toHaveBeenCalledTimes(1)

    slow.resolve()
    await pending
    await vi.advanceTimersByTimeAsync(10_000)
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(true)
    page.dispose()
  })

  it('queues one fresh load after repeated returns during an older request', async () => {
    const first = deferred()
    const second = deferred()
    const load = vi.fn().mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()
    const oldIsCurrent = load.mock.calls[0]?.[1]

    page.setVisible(false)
    page.setVisible(true)
    page.setVisible(false)
    page.setVisible(true)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(oldIsCurrent?.()).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)

    first.resolve()
    await pending
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(false)
    expect(load.mock.calls[1]?.[1]()).toBe(true)
    const refreshed = page.reload()
    second.resolve()
    await refreshed
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    page.dispose()
  })

  it('cancels a queued return load if the page hides again before the old request settles', async () => {
    const slow = deferred()
    const load = vi.fn().mockImplementationOnce(() => slow.promise).mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()
    page.setVisible(false)
    page.setVisible(true)
    page.setVisible(false)

    slow.resolve()
    await pending
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)

    page.setVisible(true)
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    page.dispose()
  })

  it('skips intermediate identities and lets only the latest account commit local state', async () => {
    let account = 'account-a'
    const first = deferred()
    const second = deferred()
    const startedAccounts: string[] = []
    const committedAccounts: string[] = []
    const load = vi.fn(async (_silent: boolean, isCurrent: () => boolean) => {
      const startedAccount = account
      startedAccounts.push(startedAccount)
      await (startedAccounts.length === 1 ? first.promise : second.promise)
      if (isCurrent()) committedAccounts.push(startedAccount)
    })
    const page = createPrivatePageLoader({ load })
    page.setReadyKey(account)
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()

    account = 'account-b'
    page.setReadyKey(account)
    account = 'account-c'
    page.setReadyKey(account)
    expect(load.mock.calls[0]?.[1]()).toBe(false)
    first.resolve()
    await pending
    await flushLoads()
    expect(startedAccounts).toEqual(['account-a', 'account-c'])
    expect(committedAccounts).toEqual([])

    const latest = page.reload()
    second.resolve()
    await latest
    expect(committedAccounts).toEqual(['account-c'])
    expect(load).toHaveBeenCalledTimes(2)
    page.dispose()
  })

  it('invalidates a logged-out request and restarts once a new account becomes ready', async () => {
    const slow = deferred()
    const load = vi.fn().mockImplementationOnce(() => slow.promise).mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()
    const isCurrent = load.mock.calls[0]?.[1]

    page.setReadyKey('')
    expect(isCurrent?.()).toBe(false)
    slow.resolve()
    await pending
    await page.reload()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)

    page.setReadyKey('account-b')
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[1]()).toBe(true)
    page.dispose()
  })

  it('releases a failed request so explicit retries and later refreshes can succeed', async () => {
    const failed = deferred()
    const error = new Error('temporary request failure')
    const load = vi.fn().mockImplementationOnce(() => failed.promise).mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()
    expect(page.reload()).toBe(pending)

    const rejection = expect(pending).rejects.toBe(error)
    failed.reject(error)
    await rejection
    await page.reload()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(load).toHaveBeenCalledTimes(3)
    expect(load.mock.calls[2]?.[0]).toBe(true)
    page.dispose()
  })

  it('disposes timers and queued work, invalidates local updates, and ignores later activation', async () => {
    const slow = deferred()
    const load = vi.fn((_silent: boolean, _isCurrent: () => boolean) => slow.promise)
    const onReady = vi.fn()
    const page = createPrivatePageLoader({ load, onReady, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()
    const isCurrent = load.mock.calls[0]?.[1]
    page.setVisible(false)
    page.setVisible(true)
    const readyCalls = onReady.mock.calls.length

    page.dispose()
    page.dispose()
    expect(isCurrent?.()).toBe(false)
    page.setReadyKey('account-b')
    page.setVisible(true)
    await page.reload()
    slow.resolve()
    await pending
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)
    expect(onReady).toHaveBeenCalledTimes(readyCalls)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not begin a scheduled load if disposed before its first microtask', async () => {
    const load = vi.fn().mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    page.dispose()
    await flushLoads()
    expect(load).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('private sibling requests', () => {
  it('waits for every sibling and reports the first rejected input even if another rejects sooner', async () => {
    const slowSuccess = deferred()
    const firstFailure = deferred()
    const fasterFailure = deferred()
    const firstError = new Error('first input failure')
    const fasterError = new Error('earliest temporal failure')
    const pending = waitForPrivateLoads([slowSuccess.promise, firstFailure.promise, fasterFailure.promise])
    let settled = false
    void pending.then(() => { settled = true }, () => { settled = true })

    fasterFailure.reject(fasterError)
    await flushLoads()
    expect(settled).toBe(false)
    firstFailure.reject(firstError)
    await flushLoads()
    expect(settled).toBe(false)
    slowSuccess.resolve()
    await expect(pending).rejects.toBe(firstError)
    expect(settled).toBe(true)
    await expect(waitForPrivateLoads([])).resolves.toBeUndefined()
    await expect(waitForPrivateLoads([Promise.resolve('complete')])).resolves.toBeUndefined()
  })

  it('keeps the page lock after a fast sibling failure until a slow sibling finishes', async () => {
    const failed = deferred()
    const slow = deferred()
    const error = new Error('sibling failure')
    const load = vi.fn().mockImplementationOnce(() => waitForPrivateLoads([failed.promise, slow.promise])).mockResolvedValue(undefined)
    const page = createPrivatePageLoader({ load, refreshMs: 10_000 })
    page.setReadyKey('account-a')
    page.setVisible(true)
    const pending = page.reload()
    await flushLoads()

    failed.reject(error)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)
    expect(page.reload()).toBe(pending)

    const rejection = expect(pending).rejects.toBe(error)
    slow.resolve()
    await rejection
    await page.reload()
    expect(load).toHaveBeenCalledTimes(2)
    page.dispose()
  })
})


describe('private page Vue lifecycle binding', () => {
  it('reacts to restored account and phone readiness without another show, then respects hide and disposal', async () => {
    const session = reactive({
      signedIn: false,
      account: undefined as { id: string; role: string; phoneBound: boolean } | undefined,
    })
    const load = vi.fn().mockResolvedValue(undefined)
    const reload = usePrivatePageLoad({
      load,
      refreshMs: 10_000,
      readyKey: () => session.signedIn && session.account?.role === 'artist' && session.account.phoneBound
        ? `${session.account.role}:${session.account.id}`
        : '',
    })
    lifecycle.show[0]!()
    await nextTick()
    await flushLoads()
    expect(load).not.toHaveBeenCalled()

    session.signedIn = true
    session.account = { id: 'artist-a', role: 'artist', phoneBound: false }
    await nextTick()
    await flushLoads()
    expect(load).not.toHaveBeenCalled()
    session.account.phoneBound = true
    await nextTick()
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(1)

    lifecycle.hide[0]!()
    session.account.id = 'artist-b'
    await nextTick()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(1)
    lifecycle.show[0]!()
    await flushLoads()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toBe(false)

    lifecycle.unmount[0]!()
    session.account.id = 'artist-c'
    await nextTick()
    lifecycle.show[0]!()
    lifecycle.unload[0]!()
    await reload()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(load).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
})

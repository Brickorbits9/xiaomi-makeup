import { describe, expect, it, vi } from 'vitest'
import { createConfirmedAction } from './confirmedAction'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function setup() {
  const session = { generation: 1, getSessionGeneration() { return this.generation }, isSessionCurrent(value: number) { return this.generation === value } }
  return { session, controller: createConfirmedAction(session), action: vi.fn(), error: vi.fn() }
}

describe('确认弹窗与业务操作共用同一把交互锁', () => {
  it('快速重复点击只打开一次确认，提交完成前不能再次提交', async () => {
    const { controller, error } = setup()
    const modal = deferred<boolean>(), request = deferred<void>()
    const confirmation = vi.fn(() => modal.promise), action = vi.fn(() => request.promise)
    const first = controller.run(confirmation, action, error)
    expect(await controller.run(confirmation, action, error)).toBe(false)
    expect(confirmation).toHaveBeenCalledOnce()
    modal.resolve(true)
    await vi.waitFor(() => expect(action).toHaveBeenCalledOnce())
    expect(await controller.run(confirmation, action, error)).toBe(false)
    request.resolve()
    expect(await first).toBe(true)
    expect(await controller.run(() => Promise.resolve(true), action, error)).toBe(true)
    expect(action).toHaveBeenCalledTimes(2)
  })

  it('取消弹窗不提交，并能重新打开', async () => {
    const { controller, action, error } = setup()
    const process = (confirmed: boolean) => { if (confirmed) action() }
    await controller.run(() => Promise.resolve(false), process, error)
    expect(action).not.toHaveBeenCalled()
    await controller.run(() => Promise.resolve(true), process, error)
    expect(action).toHaveBeenCalledOnce()
  })

  it.each(['signout', 'leave'] as const)('%s 后返回的确认不会对新会话提交', async (boundary) => {
    const { session, controller, action, error } = setup(), modal = deferred<boolean>()
    const first = controller.run(() => modal.promise, action, error)
    if (boundary === 'signout') session.generation += 1
    else controller.invalidate()
    modal.resolve(true)
    expect(await first).toBe(false)
    expect(action).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    await controller.run(() => Promise.resolve(true), action, error)
    expect(action).toHaveBeenCalledOnce()
  })

  it('请求完成时可检查页面仍有效，离页后不显示旧操作反馈', async () => {
    const { controller, error } = setup(), request = deferred<void>(), feedback = vi.fn()
    const action = async (_result: boolean, isCurrent: () => boolean) => { await request.promise; if (isCurrent()) feedback() }
    const first = controller.run(() => Promise.resolve(true), action, error)
    await Promise.resolve()
    controller.invalidate()
    request.resolve()
    await first
    expect(feedback).not.toHaveBeenCalled()
  })

  it('弹窗或请求失败均释放锁，错误只反馈给当前页面', async () => {
    const { controller, action, error } = setup()
    const failed = new Error('modal unavailable')
    await controller.run(() => Promise.reject(failed), action, error)
    expect(error).toHaveBeenCalledWith(failed)
    await controller.run(() => Promise.resolve(true), () => Promise.reject(new Error('request unavailable')), error)
    expect(error).toHaveBeenCalledTimes(2)
    const stale = deferred<boolean>()
    const first = controller.run(() => stale.promise, action, error)
    controller.invalidate(); stale.reject(failed); await first
    expect(error).toHaveBeenCalledTimes(2)
    await controller.run(() => Promise.resolve(true), action, error)
    expect(action).toHaveBeenCalledOnce()
  })
})

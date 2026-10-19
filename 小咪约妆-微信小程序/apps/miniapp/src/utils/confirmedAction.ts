interface InteractionSession {
  getSessionGeneration(): number
  isSessionCurrent(value: number): boolean
}

/** Hold one lock from opening a confirmation through finishing its request. */
export function createConfirmedAction(session: InteractionSession) {
  let pending = false
  let revision = 0

  async function run<T>(
    confirmation: () => Promise<T>,
    action: (result: T, isCurrent: () => boolean) => void | Promise<void>,
    onError: (cause: unknown) => void,
  ): Promise<boolean> {
    if (pending) return false
    pending = true
    const startedAt = revision
    const generation = session.getSessionGeneration()
    const isCurrent = () => revision === startedAt && session.isSessionCurrent(generation)
    try {
      const result = await confirmation()
      // A modal may complete after leaving the page or changing accounts.
      if (!isCurrent()) return false
      await action(result, isCurrent)
      return true
    } catch (cause) {
      if (isCurrent()) onError(cause)
      return false
    } finally {
      pending = false
    }
  }

  return { run, invalidate: () => { revision += 1 } }
}

import { watch } from 'vue'

interface DraftAccount { id: string; role: string; phoneBound?: boolean; emailBound?: boolean; status?: string }

/** Drop only unsaved page state when an account boundary changes. Saved store data is untouched. */
export function useAccountDraftReset(source: () => DraftAccount | null | undefined, reset: () => void) {
  return watch(() => {
    const account = source()
    return account ? `${account.id}:${account.role}:${Boolean(account.phoneBound)}:${Boolean(account.emailBound)}:${account.status || ''}` : ''
  }, reset, { immediate: true, flush: 'sync' })
}

/** A delayed picker/upload/save result must not repopulate the next account's draft. */
export function captureAccountDraftSession(store: { getSessionGeneration(): number; isSessionCurrent(value: number): boolean }) {
  const generation = store.getSessionGeneration()
  return () => store.isSessionCurrent(generation)
}

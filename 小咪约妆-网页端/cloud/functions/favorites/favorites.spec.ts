import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ user: { id: 'alice' } as { id: string } | undefined, lists: new Map<string, { workIds: string[] }>() }))
vi.mock('../../shared/runtime', () => ({
  AppError: class extends Error { constructor(public code: string, message: string) { super(message) } },
  createMain: (handler: (action: string, payload: Record<string, unknown>) => Promise<unknown>) => handler,
  currentUser: async () => { if (!state.user) throw new Error('请先登录'); return state.user },
  requireVerifiedIdentity: () => {}, stringField: (p: Record<string, unknown>, key: string) => String(p[key]),
  db: { collection: () => ({ doc: (id: string) => ({ get: async () => ({ data: state.lists.get(id) }), set: async ({ data }: { data: { workIds: string[] } }) => { state.lists.set(id, data) } }) }), runTransaction: async (handler: (tx: unknown) => unknown) => handler({ collection: () => ({ doc: (id: string) => ({ get: async () => ({ data: state.lists.get(id) }), set: async ({ data }: { data: { workIds: string[] } }) => { state.lists.set(id, data) } }) }) }) },
}))
vi.mock('../../shared/schedule', () => ({ optionalDocument: async (ref: { get: () => Promise<{ data: unknown }> }) => (await ref.get()).data }))
vi.mock('../../repositories/collections', () => ({ getById: async (collection: string) => collection === 'works' ? { status: 'APPROVED', rightsConfirmed: true, artistId: 'artist' } : collection === 'artistProfiles' ? { status: 'APPROVED', disabled: false, userId: 'artist-owner' } : { status: 'ACTIVE' } }))
vi.mock('../public/index', () => ({ getPublicCatalog: async () => ({ works: [{ id: 'visible' }] }) }))
import { main } from './index'
const run = main as unknown as (action: string, payload: Record<string, unknown>) => Promise<string[]>
beforeEach(() => { state.user = { id: 'alice' }; state.lists.clear() })
describe('account favorites', () => {
  it('ignores a supplied owner and keeps other accounts isolated', async () => {
    await run('set', { id: 'work', selected: true, userId: 'bob' })
    expect(state.lists.get('alice')?.workIds).toEqual(['work'])
    state.user = { id: 'bob' }
    expect(await run('list', {})).toEqual([])
  })
  it('deduplicates repeated writes and allows removal of a no-longer-visible item', async () => {
    await run('set', { id: 'work', selected: true }); await run('set', { id: 'work', selected: true })
    expect(await run('set', { id: 'work', selected: false })).toEqual([])
  })
  it('imports only publicly visible legacy ids after explicit import action', async () => {
    expect(await run('import', { ids: ['visible', 'private', 'visible'] })).toEqual(['visible'])
  })
  it('rejects anonymous calls and malformed selection', async () => {
    await expect(run('set', { id: 'work', selected: 'true' })).rejects.toThrow()
    state.user = undefined
    await expect(run('list', {})).rejects.toThrow('请先登录')
  })
})

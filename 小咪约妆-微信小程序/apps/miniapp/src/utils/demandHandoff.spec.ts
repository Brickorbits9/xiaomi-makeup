import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MakeupDemand } from '@makeup-tool/contracts'
import { clearDemandHandoffs, readConfirmedDemand, saveConfirmedDemand } from './demandHandoff'

const owner = { id: 'consumer-a', role: 'CONSUMER', generation: 2 }
const demand: MakeupDemand = { areaId: 'sysu-zhuhai', scene: '毕业照', style: '日常妆', people: 3, budgetPerPerson: 300, date: '2026-11-01', finishTime: '11:30', needsHair: true, onSite: false, notes: '白色上衣' }
const selection = { artistId: 'artist-a', serviceId: 'service-a', people: 1, startAt: '2026-11-01T01:00:00.000Z', endAt: '2026-11-01T02:00:00.000Z' }

beforeEach(() =>
{
  clearDemandHandoffs()
  vi.useRealTimers()
})

describe('confirmed demand handoff', () =>
{
  it('keeps confirmed fields and the selected service without copying photo or AI extras', () =>
  {
    const input = { ...demand, photo: 'data:private', landmarks: [1, 2], rawAi: 'unconfirmed' }
    const token = saveConfirmedDemand(input, selection, owner)
    const saved = readConfirmedDemand(token, owner, 'artist-a')!
    expect(saved).toEqual({ demand, selection })
    input.notes = 'later edit'
    saved.demand.notes = 'mutation'
    expect(readConfirmedDemand(token, owner, 'artist-a')?.demand.notes).toBe('白色上衣')
  })
  it('does not expose a handoff to another artist or account', () =>
  {
    const token = saveConfirmedDemand(demand, selection, owner)
    expect(readConfirmedDemand(token, owner, 'artist-b')).toBeUndefined()
    expect(readConfirmedDemand(token, { ...owner, id: 'consumer-b' }, 'artist-a')).toBeUndefined()
  })
  it('does not restore a previous sign-in even for the same account', () =>
  {
    const token = saveConfirmedDemand(demand, selection, owner)
    expect(readConfirmedDemand(token, { ...owner, generation: 3 }, 'artist-a')).toBeUndefined()
  })
  it('expires temporary demand and never creates a guest handoff', () =>
  {
    vi.useFakeTimers()
    const token = saveConfirmedDemand(demand, selection, owner)
    vi.advanceTimersByTime(2 * 60 * 60 * 1000)
    expect(readConfirmedDemand(token, owner, 'artist-a')).toBeUndefined()
    expect(saveConfirmedDemand(demand, selection, { ...owner, id: '' })).toBe('')
  })
})

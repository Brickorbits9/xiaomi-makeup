import type { MakeupDemand } from '@makeup-tool/contracts'

export interface DemandHandoffOwner
{
  id: string
  role: string
  generation: number
}

export interface DemandSelection
{
  artistId: string
  serviceId: string
  startAt?: string
  endAt?: string
  people?: number
}

export interface ConfirmedDemandHandoff
{
  demand: MakeupDemand
  selection: DemandSelection
}

interface DemandEntry extends ConfirmedDemandHandoff
{
  ownerKey: string
  expiresAt: number
}

const entries = new Map<string, DemandEntry>()
const lifetimeMs = 2 * 60 * 60 * 1000

function ownerKey(owner: DemandHandoffOwner)
{
  return `${owner.id}:${owner.role}:${owner.generation}`
}

function copyDemand(demand: MakeupDemand): MakeupDemand
{
  return {
    areaId: demand.areaId,
    scene: demand.scene,
    style: demand.style,
    people: demand.people,
    notes: demand.notes,
    ...(demand.budgetPerPerson !== undefined ? { budgetPerPerson: demand.budgetPerPerson } : {}),
    ...(demand.date ? { date: demand.date } : {}),
    ...(demand.finishTime ? { finishTime: demand.finishTime } : {}),
    ...(typeof demand.needsHair === 'boolean' ? { needsHair: demand.needsHair } : {}),
    ...(typeof demand.onSite === 'boolean' ? { onSite: demand.onSite } : {}),
  }
}

function copySelection(selection: DemandSelection): DemandSelection
{
  return {
    artistId: selection.artistId,
    serviceId: selection.serviceId,
    ...(selection.startAt ? { startAt: selection.startAt } : {}),
    ...(selection.endAt ? { endAt: selection.endAt } : {}),
    ...(selection.people ? { people: selection.people } : {}),
  }
}

function pruneEntries(owner: DemandHandoffOwner)
{
  const key = ownerKey(owner)
  for (const [token, entry] of entries)
  {
    if (entry.expiresAt <= Date.now() || entry.ownerKey !== key) entries.delete(token)
  }
}

export function saveConfirmedDemand(demand: MakeupDemand, selection: DemandSelection, owner: DemandHandoffOwner): string
{
  if (!owner.id) return ''
  pruneEntries(owner)
  if (entries.size >= 20) entries.delete(entries.keys().next().value || '')
  const token = `demand-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  entries.set(token, {
    demand: copyDemand(demand),
    selection: copySelection(selection),
    ownerKey: ownerKey(owner),
    expiresAt: Date.now() + lifetimeMs,
  })
  return token
}

export function readConfirmedDemand(token: string, owner: DemandHandoffOwner, artistId: string): ConfirmedDemandHandoff | undefined
{
  pruneEntries(owner)
  const entry = entries.get(token)
  if (!entry || !owner.id || entry.ownerKey !== ownerKey(owner) || entry.selection.artistId !== artistId) return
  return { demand: copyDemand(entry.demand), selection: copySelection(entry.selection) }
}

export function clearDemandHandoffs()
{
  entries.clear()
}

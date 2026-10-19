import { resolveWebImageUrls } from './webAuth'

interface Pending { id: string; resolve: (value: string) => void; reject: (cause: unknown) => void }
const cache = new Map<string, { url: string; expiresAt: number }>()
const flights = new Map<string, Promise<string>>()
const queues = new Map<string, Pending[]>()
const scheduled = new Set<string>()

/** Batch only within the current account. A prior account's private URL is never reused. */
export function resolveImageSource(src: string, accountKey: string): Promise<string> {
  if (!src.startsWith('cloud://')) return Promise.resolve(src)
  const key = `${accountKey}:${src}`
  const saved = cache.get(key)
  if (saved && saved.expiresAt > Date.now()) return Promise.resolve(saved.url)
  const flight = flights.get(key)
  if (flight) return flight
  const promise = new Promise<string>((resolve, reject) => {
    const queue = queues.get(accountKey) || []
    queue.push({ id: src, resolve, reject }); queues.set(accountKey, queue)
    if (scheduled.has(accountKey)) return
    scheduled.add(accountKey)
    setTimeout(() => void flush(accountKey), 16)
  }).finally(() => { flights.delete(key) })
  flights.set(key, promise)
  return promise
}
async function flush(accountKey: string) {
  scheduled.delete(accountKey)
  const items = queues.get(accountKey) || []
  queues.delete(accountKey)
  for (let index = 0; index < items.length; index += 30) {
    const batch = items.slice(index, index + 30)
    try {
      const urls = await resolveWebImageUrls(batch.map(item => item.id))
      for (const item of batch) {
        const url = urls[item.id]
        if (!url || !/^https:\/\//.test(url)) { item.reject(new Error('图片暂不可访问')); continue }
        if (cache.size > 300) cache.clear()
        cache.set(`${accountKey}:${item.id}`, { url, expiresAt: Date.now() + 60_000 })
        item.resolve(url)
      }
    } catch (cause) { for (const item of batch) item.reject(cause) }
  }
}
export function clearImageSourceCache() { cache.clear() }

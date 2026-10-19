import { createHash } from 'node:crypto'
import { ErrorCode } from '@makeup-tool/contracts'
import { AppError, currentIdentity, currentUser, db, requireVerifiedIdentity, type DocumentRef } from './runtime'

interface DailyUsage { day: string; count: number }
function configuredLimit(value: string | undefined, fallback: number, max: number): number {
  if (!value?.trim()) return fallback
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= max ? number : fallback
}
export function assistantDailyLimits(environment: Record<string, string | undefined> = process.env) {
  return { visitor: configuredLimit(environment.AI_DAILY_VISITOR_LIMIT, 20, 200), global: configuredLimit(environment.AI_DAILY_GLOBAL_LIMIT, 200, 5000) }
}
async function readCount(ref: DocumentRef, day: string): Promise<number> {
  let data: unknown
  try { data = (await ref.get()).data }
  catch (error) {
    // wx-server-sdk throws on an absent document by default. A missing collection or network failure is never treated as zero.
    if (error instanceof Error && /document with _id .+ does not exist/.test(error.message)) return 0
    throw error
  }
  if (!data) return 0
  const usage = data as Partial<DailyUsage>
  if (usage.day !== day || !Number.isSafeInteger(usage.count) || Number(usage.count) < 0) throw new AppError(ErrorCode.NETWORK_ERROR, 'AI 使用额度记录异常，请先使用本地整理')
  return Number(usage.count)
}

/** Reserve each potentially billed attempt before the provider call; failures are not refunded. */
export async function reserveAssistantUsage(now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10)
  const identity = await currentIdentity()
  if (identity.kind === 'web') requireVerifiedIdentity(await currentUser())
  const subject = identity.subject
  const visitorHash = createHash('sha256').update(subject).digest('hex')
  const limits = assistantDailyLimits()
  await db.runTransaction(async (transaction) => {
    const globalRef = transaction.collection('assistantUsage').doc(`global-${day}`)
    const visitorRef = transaction.collection('assistantUsage').doc(`visitor-${day}-${visitorHash}`)
    const globalCount = await readCount(globalRef, day)
    const visitorCount = await readCount(visitorRef, day)
    if (globalCount >= limits.global) throw new AppError(ErrorCode.PERMISSION_DENIED, '今日 AI 整理总额度已用完，已切换为本地整理', { reason: 'AI_GLOBAL_DAILY_LIMIT', limit: limits.global, day })
    if (visitorCount >= limits.visitor) throw new AppError(ErrorCode.PERMISSION_DENIED, '你的今日 AI 整理次数已用完，已切换为本地整理', { reason: 'AI_VISITOR_DAILY_LIMIT', limit: limits.visitor, day })
    await globalRef.set({ data: { day, count: globalCount + 1 } })
    await visitorRef.set({ data: { day, count: visitorCount + 1 } })
  })
}

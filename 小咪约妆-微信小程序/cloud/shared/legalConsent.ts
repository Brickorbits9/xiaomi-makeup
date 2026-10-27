import { randomUUID } from 'node:crypto'
import { ErrorCode, type LegalConsentReceipt, type LegalScene } from '@makeup-tool/contracts'
import { assertLegalConsentContext, assertLegalConsentReceipt, assertLegalServiceReady, getLegalServiceStatus, normalizeLegalConsentInput } from '@makeup-tool/validation'
import { AppError, db, type TransactionRef } from './runtime'

export function legalServiceStatus()
{
  return getLegalServiceStatus(process.env)
}

export function requireLegalService(scene: LegalScene)
{
  const status = legalServiceStatus()
  try
  {
    assertLegalServiceReady(status, scene)
  }
  catch (error)
  {
    throw new AppError(ErrorCode.PERMISSION_DENIED, error instanceof Error ? error.message : '正式服务暂未开放')
  }
  return status
}

function consentError(error: unknown): never
{
  throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '请重新阅读并确认协议')
}

async function readReceipt(transaction: TransactionRef, id: string): Promise<LegalConsentReceipt | undefined>
{
  try
  {
    return (await transaction.collection('legalConsents').doc(id).get()).data as LegalConsentReceipt | undefined
  }
  catch (error)
  {
    if (error instanceof Error && /document with _id .+ does not exist/.test(error.message)) return undefined
    throw error
  }
}

export async function createLegalConsent(value: unknown, subjectId: string): Promise<LegalConsentReceipt>
{
  let input
  try
  {
    input = normalizeLegalConsentInput(value)
  }
  catch (error)
  {
    consentError(error)
  }
  const status = requireLegalService(input.scene)
  if (input.serviceContextHash !== status.serviceContextHash) consentError(new Error('服务主体或数据接收方信息已变化，请重新阅读并确认'))
  const id = randomUUID()
  const receipt: LegalConsentReceipt = {
    ...input, id, subjectId, subjectType: 'account', acceptedAt: new Date().toISOString(), recordMode: 'server', operatorName: status.operatorName, contact: status.contact,
    processingBasis: 'CONSENT', retentionBasis: 'CONSENT_PROOF_AND_DISPUTE_HANDLING',
    ...(input.scene === 'STYLE_AI_SUMMARY' ? { aiProviderName: status.aiProviderName, aiProviderContact: status.aiProviderContact, aiDataRegion: 'CN' as const } : {}),
  }
  await db.collection('legalConsents').doc(id).set({ data: { ...receipt, usageRevision: 0 } })
  return receipt
}

export async function useLegalConsent(id: unknown, scene: LegalScene, subjectId: string, options: { transaction?: TransactionRef; bookingId?: string } = {}): Promise<LegalConsentReceipt>
{
  const status = requireLegalService(scene)
  if (typeof id !== 'string' || !id || id.length > 100) throw new AppError(ErrorCode.VALIDATION_ERROR, '请先阅读协议并保存授权凭证')
  const execute = async (transaction: TransactionRef) =>
  {
    const stored = await readReceipt(transaction, id)
    if (!stored) throw new AppError(ErrorCode.VALIDATION_ERROR, '授权凭证不存在，请重新确认')
    let receipt
    try
    {
      receipt = assertLegalConsentReceipt(stored, scene, subjectId)
      assertLegalConsentContext(receipt, status)
    }
    catch (error)
    {
      consentError(error)
    }
    if (scene === 'BOOKING_SERVICE' && (!options.bookingId || receipt.bookingId)) throw new AppError(ErrorCode.VALIDATION_ERROR, '预约授权凭证已使用，请为本次预约重新确认')
    await transaction.collection('legalConsents').doc(id).update({ data: { usageRevision: db.command.inc(1), lastUsedAt: new Date().toISOString(), ...(options.bookingId ? { bookingId: options.bookingId } : {}) } })
    return { ...receipt, ...(options.bookingId ? { bookingId: options.bookingId } : {}) }
  }
  return options.transaction ? execute(options.transaction) : db.runTransaction(execute)
}

export async function withdrawLegalConsent(id: string, subjectId: string): Promise<LegalConsentReceipt>
{
  return db.runTransaction(async transaction =>
  {
    const stored = await readReceipt(transaction, id)
    if (!stored || stored.subjectId !== subjectId) throw new AppError(ErrorCode.NOT_FOUND, '授权凭证不存在')
    if (stored.withdrawnAt) return stored
    const withdrawnAt = new Date().toISOString()
    await transaction.collection('legalConsents').doc(id).update({ data: { withdrawnAt, usageRevision: db.command.inc(1) } })
    return { ...stored, withdrawnAt }
  })
}

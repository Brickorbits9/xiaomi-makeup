import { randomUUID } from 'node:crypto'
import type { ClientSession } from 'mongoose'
import type { LegalConsentReceipt, LegalScene } from '@makeup-tool/contracts'
import { assertLegalConsentContext, assertLegalConsentReceipt, assertLegalServiceReady, getLegalServiceStatus, normalizeLegalConsentInput } from '@makeup-tool/validation'
import { env } from '../config/env.js'
import { AppError } from '../lib/http.js'
import { LegalConsentModel } from '../models/LegalConsent.js'

export function legalServiceStatus()
{
  return getLegalServiceStatus({ LEGAL_OPERATOR_NAME: env.LEGAL_OPERATOR_NAME, LEGAL_CONTACT: env.LEGAL_CONTACT, LEGAL_AI_PROVIDER_NAME: env.LEGAL_AI_PROVIDER_NAME, LEGAL_AI_PROVIDER_CONTACT: env.LEGAL_AI_PROVIDER_CONTACT, LEGAL_AI_DATA_REGION: env.LEGAL_AI_DATA_REGION, AI_API_BASE_URL: env.AI_API_BASE_URL })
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
    throw new AppError(503, 'LEGAL_SERVICE_UNAVAILABLE', error instanceof Error ? error.message : '正式服务暂未开放')
  }
  return status
}

function consentError(error: unknown): never
{
  throw new AppError(422, 'LEGAL_CONSENT_REQUIRED', error instanceof Error ? error.message : '请重新阅读并确认协议')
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
  await LegalConsentModel.create({ ...receipt, _id: id, usageRevision: 0 })
  return receipt
}

export async function useLegalConsent(id: unknown, scene: LegalScene, subjectId: string, options: { session?: ClientSession; bookingId?: string } = {}): Promise<LegalConsentReceipt>
{
  const status = requireLegalService(scene)
  if (typeof id !== 'string' || !id || id.length > 100) throw new AppError(422, 'LEGAL_CONSENT_REQUIRED', '请先阅读协议并保存授权凭证')
  const stored = await LegalConsentModel.findById(id).session(options.session || null).lean()
  if (!stored) throw new AppError(422, 'LEGAL_CONSENT_REQUIRED', '授权凭证不存在，请重新确认')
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
  if (scene === 'BOOKING_SERVICE' && (!options.bookingId || receipt.bookingId)) throw new AppError(409, 'LEGAL_CONSENT_ALREADY_USED', '预约授权凭证已使用，请为本次预约重新确认')
  const filter = { _id: id, subjectId, scene, version: receipt.version, contentHash: receipt.contentHash, withdrawnAt: { $exists: false }, ...(scene === 'BOOKING_SERVICE' ? { bookingId: { $exists: false } } : {}) }
  const updated = await LegalConsentModel.findOneAndUpdate(filter, { $inc: { usageRevision: 1 }, $set: { lastUsedAt: new Date().toISOString(), ...(options.bookingId ? { bookingId: options.bookingId } : {}) } }, { new: true, session: options.session }).lean()
  if (!updated) throw new AppError(409, 'LEGAL_CONSENT_CHANGED', '授权状态已变化，请重新确认')
  return { ...receipt, ...(options.bookingId ? { bookingId: options.bookingId } : {}) }
}

export async function withdrawLegalConsent(id: string, subjectId: string): Promise<LegalConsentReceipt>
{
  const stored = await LegalConsentModel.findById(id).lean()
  if (!stored || stored.subjectId !== subjectId) throw new AppError(404, 'NOT_FOUND', '授权凭证不存在')
  if (stored.withdrawnAt) return stored
  const updated = await LegalConsentModel.findOneAndUpdate({ _id: id, subjectId, withdrawnAt: { $exists: false } }, { $set: { withdrawnAt: new Date().toISOString() }, $inc: { usageRevision: 1 } }, { new: true }).lean()
  if (updated) return updated
  const latest = await LegalConsentModel.findById(id).lean()
  if (!latest || latest.subjectId !== subjectId || !latest.withdrawnAt) throw new AppError(409, 'LEGAL_CONSENT_CHANGED', '授权状态已变化，请重试')
  return latest
}

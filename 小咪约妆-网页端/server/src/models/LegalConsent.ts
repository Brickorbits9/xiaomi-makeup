import mongoose, { Schema, model, type Model } from 'mongoose'
import type { LegalConsentReceipt } from '@makeup-tool/contracts'

export interface ILegalConsent extends LegalConsentReceipt
{
  _id: string
  usageRevision: number
  lastUsedAt?: string
}

const legalConsentSchema = new Schema<ILegalConsent>(
{
  _id: { type: String, required: true },
  id: { type: String, required: true },
  scene: { type: String, enum: ['FACE_LOCAL_ANALYSIS', 'STYLE_AI_SUMMARY', 'BOOKING_SERVICE'], required: true },
  documentId: { type: String, required: true },
  version: { type: String, required: true },
  contentHash: { type: String, required: true },
  serviceContextHash: { type: String, required: true },
  accepted: { type: Boolean, required: true, validate: (value: boolean) => value === true },
  adultConfirmed: { type: Boolean, required: true, validate: (value: boolean) => value === true },
  dataProcessingConfirmed: { type: Boolean, required: true, validate: (value: boolean) => value === true },
  clientPlatform: { type: String, enum: ['web', 'wechat'], required: true },
  subjectId: { type: String, required: true, index: true },
  subjectType: { type: String, enum: ['account'], required: true },
  acceptedAt: { type: String, required: true },
  recordMode: { type: String, enum: ['server'], required: true },
  operatorName: { type: String, required: true },
  contact: { type: String, required: true },
  bookingId: String,
  withdrawnAt: String,
  aiProviderName: String,
  aiProviderContact: String,
  aiDataRegion: { type: String, enum: ['CN'] },
  processingBasis: { type: String, enum: ['CONSENT'], required: true },
  retentionBasis: { type: String, enum: ['CONSENT_PROOF_AND_DISPUTE_HANDLING'], required: true },
  usageRevision: { type: Number, default: 0 },
  lastUsedAt: String,
}, { versionKey: false })

legalConsentSchema.index({ subjectId: 1, acceptedAt: -1 })
export const LegalConsentModel = (mongoose.models.LegalConsent as Model<ILegalConsent> | undefined) ?? model<ILegalConsent>('LegalConsent', legalConsentSchema, 'legalConsents')

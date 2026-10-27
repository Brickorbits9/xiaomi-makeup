export type LegalScene = 'FACE_LOCAL_ANALYSIS' | 'STYLE_AI_SUMMARY' | 'BOOKING_SERVICE'

export interface LegalDocument
{
  id: string
  scene: LegalScene
  version: string
  contentHash: string
  title: string
  summary: string
  sections: { title: string; paragraphs: string[]; important?: boolean }[]
  declarations: { id: 'adult' | 'terms' | 'data'; label: string }[]
}

export interface LegalConsentInput
{
  scene: LegalScene
  documentId: string
  version: string
  contentHash: string
  serviceContextHash: string
  accepted: true
  adultConfirmed: true
  dataProcessingConfirmed: true
  clientPlatform: 'web' | 'wechat'
}

export interface LegalServiceStatus
{
  ready: boolean
  serviceContextHash: string
  operatorName: string
  contact: string
  recordMode: 'server' | 'device-demo'
  aiReady: boolean
  aiProviderName: string
  aiProviderContact: string
  aiDataRegion: 'CN' | ''
}

export interface LegalConsentReceipt extends LegalConsentInput
{
  id: string
  subjectId: string
  subjectType: 'account' | 'demo-device'
  acceptedAt: string
  recordMode: 'server' | 'device-demo'
  operatorName: string
  contact: string
  bookingId?: string
  withdrawnAt?: string
  aiProviderName?: string
  aiProviderContact?: string
  aiDataRegion?: 'CN'
  processingBasis?: 'CONSENT'
  retentionBasis?: 'CONSENT_PROOF_AND_DISPUTE_HANDLING'
}

export type Id = string

/** Self-reported only. Missing legacy values must never be inferred from images or names. */
export type Gender = 'male' | 'female'
export type ServiceGenderScope = 'same_gender' | 'all'

export enum UserRole {
  CONSUMER = 'CONSUMER',
  PUBLISHER = 'PUBLISHER',
  ADMIN = 'ADMIN',
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  DISABLED = 'DISABLED',
}

export enum ReviewStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  HIDDEN = 'HIDDEN',
  DISABLED = 'DISABLED',
}

export enum FeedbackReason {
  GAMBLING = 'GAMBLING',
  DRUGS = 'DRUGS',
  ILLEGAL_REDIRECT = 'ILLEGAL_REDIRECT',
  SEXUAL_CONTENT = 'SEXUAL_CONTENT',
  FALSE_INFORMATION = 'FALSE_INFORMATION',
  STOLEN_WORK = 'STOLEN_WORK',
  FRAUD = 'FRAUD',
  OTHER = 'OTHER',
}

export enum FeedbackStatus {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  IGNORED = 'IGNORED',
}

export enum ErrorCode {
  AUTH_REQUIRED = 'AUTH_REQUIRED',
  PUBLISHER_REQUIRED = 'PUBLISHER_REQUIRED',
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  NOT_FOUND = 'NOT_FOUND',
  CONTENT_NOT_PUBLIC = 'CONTENT_NOT_PUBLIC',
  NETWORK_ERROR = 'NETWORK_ERROR',
}

export type ApiResult<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; error: { code: ErrorCode; message: string; details?: unknown }; requestId: string }

export interface ApiEnvelope<T> {
  success: true
  data: T
  requestId: string
}

export interface ApiFailure {
  success: false
  error: { code: string; message: string; details?: unknown }
  requestId: string
}

export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface UserAccount {
  id: Id
  role: UserRole
  status: AccountStatus
  createdAt: string
  phoneBound?: boolean
  /** A verified CloudBase email identity; never implies a verified phone. */
  emailBound?: boolean
  wechatBound?: boolean
  phoneMasked?: string
  emailMasked?: string
  lastLoginAt?: string
  /** Private account identity, returned only to the signed-in account owner. */
  personalProfile?: PersonalProfile
}

export interface SessionUser extends UserAccount {}

export interface PersonalProfileInput {
  /** Optional for legacy reads; required by every new profile save. */
  gender?: Gender
  nickname: string
  avatar: string
  bio: string
}

/** Independent from the reviewed public ArtistProfile. */
export interface PersonalProfile extends PersonalProfileInput {
  updatedAt: string
}

export interface AuthSession {
  token: string
  user: SessionUser
}

export interface AreaOption {
  id: Id
  name: string
  shortName: string
  city: string
  enabled: boolean
}

export interface ServiceItem {
  id: Id
  name: string
  description: string
  referencePrice: number
  priceUnit: string
  durationMinutes?: number
  inclusions?: string[]
  supportsOnSite?: boolean
  maxPeople?: number
}

export interface ContactSettings {
  wechatId: string
  phone: string
  showWechat: boolean
  showPhone: boolean
  contactConsentAt?: string
  contactUpdatedAt?: string
}

export interface PublicContact {
  wechatId?: string
  phone?: string
}

export interface ArtistProfile {
  /** Public self-reported gender from the owning account. */
  gender?: Gender
  /** Unset legacy policies cannot accept a new booking. */
  serviceGenderScope?: ServiceGenderScope
  id: Id
  userId: Id
  displayName: string
  avatar: string
  bio: string
  areaIds: Id[]
  styles: string[]
  scenes: string[]
  referencePrice: number
  rating?: number
  services: ServiceItem[]
  serviceNotes: string
  contacts: ContactSettings
  publicContact?: PublicContact
  status: ReviewStatus
  rejectReason?: string
  disabled: boolean
  isDemo: boolean
  createdAt: string
  updatedAt: string
  moderationFlags?: ContentRiskFlag[]
}

export interface Work {
  id: Id
  artistId: Id
  image: string
  title: string
  description: string
  tags: string[]
  style: string
  scene: string
  areaId: Id
  referencePrice: number
  favoriteCount?: number
  status: ReviewStatus
  rejectReason?: string
  rightsConfirmed: boolean
  isDemo: boolean
  createdAt: string
  updatedAt: string
  moderationFlags?: ContentRiskFlag[]
}

export type FeedbackTargetType = 'WORK' | 'ARTIST' | 'APP'

export interface FeedbackReport {
  id: Id
  targetType: FeedbackTargetType
  targetId?: Id
  reason: FeedbackReason
  description?: string
  status: FeedbackStatus
  handledReason?: string
  createdAt: string
  updatedAt: string
}

export interface AppConfig {
  id: Id
  defaultAreaId: Id
  areas: AreaOption[]
  styleTags: string[]
  sceneTags: string[]
  priceRanges: Array<{ id: string; label: string; min?: number; max?: number }>
  supportNotice: string
  updatedAt: string
}

export interface ModerationAction {
  id: Id
  adminUserId: Id
  action: 'APPROVE' | 'REJECT' | 'HIDE' | 'DELETE_WORK' | 'DISABLE_PUBLISHER' | 'RESOLVE_REPORT' | 'IGNORE_REPORT' | 'DISABLE_ACCOUNT' | 'RESTORE_ACCOUNT' | 'SAVE_CAMPAIGN'
  targetType: 'ARTIST_PROFILE' | 'WORK' | 'PUBLISHER' | 'FEEDBACK_REPORT' | 'ACCOUNT' | 'CAMPAIGN'
  targetId: Id
  reason: string
  createdAt: string
}

export interface PublicCatalog {
  config: AppConfig
  artists: ArtistProfile[]
  works: Work[]
}

export interface WorkFilters {
  query: string
  areaId: Id
  style: string
  scene: string
  priceMin?: number
  priceMax?: number
  viewMode?: 'works' | 'artists'
}

export interface MakeupDemand {
  areaId: string
  scene: string
  style: string
  budgetPerPerson?: number
  people: number
  date?: string
  finishTime?: string
  needsHair?: boolean
  onSite?: boolean
  notes: string
}

export interface DemandParseResult {
  demand: MakeupDemand
  source: 'rules' | 'ai'
  questions: string[]
  notice?: string
}

export interface MatchCandidate {
  artistId: string
  serviceId: string
  workId?: string
  referencePrice: number
  priceUnit: string
  reasons: string[]
  confirmations: string[]
  score: number
  strategyVersion: string
}

export type MatchFeedbackReason = 'budget' | 'style' | 'location' | 'service' | 'other'
export interface MatchFeedback {
  id: string
  sessionId: string
  artistId: string
  demandSignature: string
  kind: 'suitable' | 'not_suitable' | 'contact_intent'
  reason?: MatchFeedbackReason
  createdAt: string
}

export interface MatchFeedbackSummary {
  sessions: number
  suitable: number
  unsuitable: number
  contactIntent: number
  reasons: Partial<Record<MatchFeedbackReason, number>>
}

export interface AssistantStatus {
  configured: boolean
  mode: 'rules' | 'ai'
}

/** Coarse, editable appearance references; never identity, raw landmarks or a photo. */
export interface FaceFeatureSummary {
  version: 1
  source: 'wechat-vk' | 'mediapipe' | 'manual'
  faceShape: 'oval' | 'round' | 'long' | 'square' | 'heart' | 'unknown'
  /** Rule stability label, not a calibrated model probability. */
  confidence: 'low' | 'medium' | 'high'
  eyeSpacing: 'close' | 'balanced' | 'wide' | 'unknown'
  eyeAspect: 'narrow' | 'balanced' | 'round' | 'unknown'
  noseWidth: 'narrow' | 'balanced' | 'wide' | 'unknown'
  lipFullness: 'thin' | 'balanced' | 'full' | 'unknown'
}

export type StyleSkinSelfReport = 'dry' | 'oily' | 'combination' | 'balanced' | 'sensitive' | 'unsure'
export type MakeupStyleId = 'natural' | 'rose' | 'defined' | 'vintage' | 'photogenic' | 'bridal' | 'stage'
export interface StyleCatalogItem {
  id: MakeupStyleId
  title: string
  catalogStyle: string
  keywords: readonly string[]
  description: string
}
export interface StyleAgentRequest {
  features: FaceFeatureSummary
  preference: string
  scene?: string
  skinSelfReport?: StyleSkinSelfReport
  useAi: boolean
  /** Required for an external AI call; the image remains on device. */
  consentVersion?: 'style-summary-v1'
  consentReceiptId?: string
}
export interface MakeupStyleRecommendation {
  styleId: MakeupStyleId
  title: string
  catalogStyle: string
  reason: string
  tips: string[]
  keywords: string[]
}
export interface StylePlanResult {
  source: 'rules' | 'ai'
  featureNotes: string[]
  interpretation: string
  recommendations: MakeupStyleRecommendation[]
  notice: string
}

export interface ArtistProfileInput {
  serviceGenderScope?: ServiceGenderScope
  displayName: string
  avatar: string
  bio: string
  areaIds: Id[]
  styles: string[]
  scenes: string[]
  referencePrice: number
  services: ServiceItem[]
  serviceNotes: string
  contacts: ContactSettings
}

export interface WorkInput {
  id?: Id
  image: string
  title: string
  description: string
  tags: string[]
  style: string
  scene: string
  areaId: Id
  referencePrice: number
  rightsConfirmed: boolean
}

export type PortalRole = 'consumer' | 'artist' | 'admin'
export type ContentRiskFlag = 'sexual' | 'gambling' | 'drugs' | 'redirect' | 'fraud'

export enum BookingStatus {
  REQUESTED = 'REQUESTED',
  CONFIRMED = 'CONFIRMED',
  DECLINED = 'DECLINED',
  CANCELLED = 'CANCELLED',
  COMPLETED = 'COMPLETED',
}

export interface ServiceFeeRule
{
  version: string
  currency: 'CNY'
  consumerRateBps: number
  artistRateBps: number
}

export interface ServiceFeeBreakdown
{
  rule: ServiceFeeRule
  baseAmountCents: number
  consumerFeeCents: number
  artistFeeCents: number
  consumerPayableCents: number
  artistReceivableCents: number
  platformFeeCents: number
}

export interface ServiceFeeEstimate
{
  basis: 'REFERENCE_ONLY'
  unitPriceCents: number
  priceUnit: string
  quantity: number
  breakdown: ServiceFeeBreakdown
}

export interface BookingInput
{
  artistId: Id
  serviceId: Id
  consumerName: string
  startAt: string
  endAt: string
  people: number
  location: string
  notes: string
  contactConfirmed: boolean
  archiveConsent: boolean
  demandSnapshot?: MakeupDemand
  consentReceiptId?: string
}

export interface Booking extends BookingInput
{
  id: Id
  consumerId: Id
  publisherUserId: Id
  providerConsentReceiptId?: string
  artistName: string
  serviceName: string
  referencePrice: number
  priceUnit: string
  feeRule?: ServiceFeeRule
  feeEstimate?: ServiceFeeEstimate | null
  paymentStatus?: 'NOT_ENABLED'
  contactPhone: string
  /** Verified account email, shared only with authorized booking participants. */
  contactEmail?: string
  status: BookingStatus
  statusReason?: string
  expiresAt?: string
  createdAt: string
  updatedAt: string
}

export interface AvailabilityInput {
  startAt: string
  endAt: string
  note: string
}
export interface AvailabilityBlock extends AvailabilityInput {
  id: Id
  artistId: Id
  publisherUserId: Id
  createdAt: string
}

export interface ClientRecordInput {
  id?: Id
  sourceBookingId?: Id
  name: string
  phone: string
  wechatId: string
  preferences: string
  preparationNotes: string
  consentConfirmed: boolean
}
export interface ClientRecord extends ClientRecordInput {
  id: Id
  publisherUserId: Id
  createdAt: string
  updatedAt: string
}

export interface PlatformNotification {
  id: Id
  userId: Id
  bookingId?: Id
  campaignId?: Id
  kind: 'BOOKING_NEW' | 'BOOKING_STATUS' | 'REMINDER' | 'CAMPAIGN'
  title: string
  body: string
  readAt?: string
  createdAt: string
}

export enum CampaignStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  CLOSED = 'CLOSED',
}
export interface CampaignInput {
  id?: Id
  title: string
  areaId: Id
  scene: string
  date: string
  people: number
  budgetPerPerson?: number
  description: string
  sponsorName: string
  isSponsored: boolean
  status: CampaignStatus
  assignedArtistIds: Id[]
}
export interface Campaign extends CampaignInput {
  id: Id
  createdBy: Id
  createdAt: string
  updatedAt: string
}
export interface ManagedAccount extends UserAccount {
  profileId?: Id
  displayName?: string
  workCount: number
  riskLabels: string[]
  disabledReason?: string
}
export interface ReminderSettings {
  enabled: boolean
  templateId: string
}

export * from './availability.js'

export * from './legalConsent.js'

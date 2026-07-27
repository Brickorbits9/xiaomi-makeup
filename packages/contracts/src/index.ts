export type Id = string

export enum UserRole {
  CONSUMER = 'CONSUMER',
  ARTIST = 'ARTIST',
  ADMIN = 'ADMIN',
}

export enum VerificationStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  NEED_MORE_INFO = 'NEED_MORE_INFO',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum ContentReviewStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  HIDDEN = 'HIDDEN',
}

export enum AvailabilityStatus {
  AVAILABLE = 'AVAILABLE',
  SOFT_LOCKED = 'SOFT_LOCKED',
  BOOKED = 'BOOKED',
  BLOCKED = 'BLOCKED',
}

export enum OrderStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  IN_SERVICE = 'IN_SERVICE',
  COMPLETED = 'COMPLETED',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMockStatus {
  NOT_STARTED = 'NOT_STARTED',
  DEPOSIT_SIMULATED = 'DEPOSIT_SIMULATED',
  REFUND_SIMULATED = 'REFUND_SIMULATED',
}

export enum RiskFlag {
  CONTACT_INFO = 'CONTACT_INFO',
  QR_CODE = 'QR_CODE',
  EXTERNAL_LINK = 'EXTERNAL_LINK',
  SEXUAL_CONTENT = 'SEXUAL_CONTENT',
  ABUSE = 'ABUSE',
  COPYRIGHT = 'COPYRIGHT',
  OTHER = 'OTHER',
}

export enum ErrorCode {
  AUTH_REQUIRED = 'AUTH_REQUIRED',
  ARTIST_NOT_VERIFIED = 'ARTIST_NOT_VERIFIED',
  SLOT_CONFLICT = 'SLOT_CONFLICT',
  ORDER_STATE_INVALID = 'ORDER_STATE_INVALID',
  CONTENT_RISK = 'CONTENT_RISK',
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  NOT_FOUND = 'NOT_FOUND',
  NETWORK_ERROR = 'NETWORK_ERROR',
}

export type ApiResult<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; error: { code: ErrorCode; message: string; details?: unknown }; requestId: string }

export interface User {
  id: Id
  nickname: string
  avatar: string
  roles: UserRole[]
  defaultAreaId: Id
  status: 'ACTIVE' | 'DISABLED'
  privacyVersion: string
  createdAt: string
}

export interface HotArea {
  id: Id
  cityCode: string
  districtCode: string
  name: string
  shortName: string
  description: string
  heatScore?: number
  status: 'CANDIDATE' | 'ENABLED' | 'HOT' | 'DISABLED'
}

export interface ArtistStats {
  completedOrders: number
  rating?: number
  onTimeRate?: number
  reviewCount: number
}

export interface ArtistProfile {
  id: Id
  userId: Id
  displayName: string
  avatar: string
  coverTone: 'stone' | 'gold' | 'rose' | 'sage' | 'ink' | 'pearl'
  verificationStatus: VerificationStatus
  bio: string
  skills: string[]
  sceneTags: string[]
  areaIds: Id[]
  areaName: string
  stats: ArtistStats
  nextAvailableLabel: string
  featured: boolean
}

export interface MediaItem {
  id: Id
  url: string
  alt: string
  aspectRatio: number
  tone: ArtistProfile['coverTone']
}

export interface PostMetrics {
  likes: number
  favorites: number
  comments: number
}

export interface Post {
  id: Id
  artistId: Id
  media: MediaItem[]
  title: string
  content: string
  tags: string[]
  scene: string
  areaId: Id
  areaName: string
  linkedServiceId?: Id
  reviewStatus: ContentReviewStatus
  metrics: PostMetrics
  createdAt: string
}

export interface ServiceAddon {
  id: Id
  name: string
  price: number
  unit: string
}

export interface ArtistService {
  id: Id
  artistId: Id
  name: string
  summary: string
  priceFrom: number
  priceUnit: string
  durationMin: number
  bufferMin: number
  scenes: string[]
  inclusions: string[]
  addons: ServiceAddon[]
  preparation: string[]
  cancellationPolicy: string
  status: ContentReviewStatus
}

export interface AvailabilitySlot {
  id: Id
  artistId: Id
  date: string
  startAt: string
  endAt: string
  status: AvailabilityStatus
  orderId?: Id
}

export interface BookingRequirement {
  scene: string
  peopleCount: number
  style: string
  roleAndOutfit: string
  areaPreference: string
  allergyNotes: string
  referenceImages: string[]
}

export interface OrderPricing {
  servicePrice: number
  addonEstimate: number
  finalPrice?: number
  mockDeposit: number
  currency: 'CNY'
}

export interface Order {
  id: Id
  consumerId: Id
  artistId: Id
  serviceId: Id
  slotId: Id
  requirement: BookingRequirement
  pricing: OrderPricing
  status: OrderStatus
  paymentMockStatus: PaymentMockStatus
  cancelReason?: string
  createdAt: string
  updatedAt: string
}

export interface Message {
  id: Id
  orderId: Id
  senderId: Id | 'SYSTEM'
  type: 'TEXT' | 'IMAGE' | 'SYSTEM'
  content: string
  riskFlags: RiskFlag[]
  createdAt: string
}

export interface ReviewDimensions {
  makeup: number
  communication: number
  punctuality: number
  recommendation: number
}

export interface Review {
  id: Id
  orderId: Id
  consumerId: Id
  artistId: Id
  dimensions: ReviewDimensions
  content: string
  media: string[]
  status: ContentReviewStatus
  createdAt: string
}

export interface VerificationApplication {
  id: Id
  userId: Id
  realNameMasked: string
  serviceArea: string
  bio: string
  skills: string[]
  materials: string[]
  representativePostIds: Id[]
  rightsConfirmed: boolean
  status: VerificationStatus
  reviewReason?: string
  createdAt: string
  updatedAt: string
}

export interface Comment {
  id: Id
  postId: Id
  userId: Id
  nickname: string
  content: string
  riskFlags: RiskFlag[]
  createdAt: string
}

export interface BookingDraft {
  artistId: Id
  serviceId: Id
  slotId: Id
  requirement: BookingRequirement
}

export interface SearchFilters {
  query: string
  areaId: Id
  scene: string
  style: string
  priceMax?: number
  date?: string
  sort: 'RECOMMENDED' | 'DISTANCE' | 'RATING' | 'AVAILABILITY'
}

export interface AuditLog {
  id: Id
  actorId: Id
  action: string
  targetType: string
  targetId: Id
  before?: unknown
  after?: unknown
  reason: string
  createdAt: string
}

/** 统一 API 与 Admin Dashboard 使用的 MVP 数据契约。 */
export enum AccountStatus {
  NORMAL = 'NORMAL',
  FROZEN = 'FROZEN',
  DEACTIVATED = 'DEACTIVATED',
}

export enum CertificationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum ArtworkStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum ServiceType {
  WEDDING = 'WEDDING',
  PORTRAIT = 'PORTRAIT',
  DAILY = 'DAILY',
  EVENT = 'EVENT',
}

export enum ReportReason {
  SEXUAL_CONTENT = 'SEXUAL_CONTENT',
  FALSE_INFORMATION = 'FALSE_INFORMATION',
  STOLEN_WORK = 'STOLEN_WORK',
  FRAUD = 'FRAUD',
  OTHER = 'OTHER',
}

export enum ReportStatus {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  IGNORED = 'IGNORED',
}

export type ReportTargetType = 'ARTWORK' | 'PROFILE' | 'COMMENT'

export interface SessionUser {
  id: Id
  nickname: string
  avatar: string
  phone?: string
  role: UserRole
  status: AccountStatus
  createdTime: string
}

export interface AuthSession {
  token: string
  user: SessionUser
}

export interface ArtistCertificationRecord {
  id: Id
  userId: Id
  applicant?: Pick<SessionUser, 'id' | 'nickname' | 'avatar' | 'phone'>
  realName: string
  avatar: string
  bio: string
  idCardImages: string[]
  certificateImages: string[]
  portfolio: string[]
  status: CertificationStatus
  rejectReason?: string
  reviewedAt?: string
  createdTime: string
  updatedTime: string
}

export interface ArtworkRecord {
  id: Id
  artistId: Id
  artist?: Pick<SessionUser, 'id' | 'nickname' | 'avatar'>
  images: string[]
  description: string
  price: number
  serviceType: ServiceType
  status: ArtworkStatus
  deleted: boolean
  reportCount: number
  createdTime: string
  updatedTime: string
}

export interface ReportRecord {
  id: Id
  reportUser: Id
  reporter?: Pick<SessionUser, 'id' | 'nickname' | 'avatar'>
  targetType: ReportTargetType
  targetId: Id
  reason: ReportReason
  description?: string
  status: ReportStatus
  createdTime: string
  handledAt?: string
}

export interface PageResult<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export interface ApiEnvelope<T> {
  success: true
  data: T
  requestId: string
}

export interface ApiFailure {
  success: false
  error: {
    code: string
    message: string
    details?: unknown
  }
  requestId: string
}

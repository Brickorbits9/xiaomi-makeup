import mongoose, { Schema, model, type Model, type Types } from 'mongoose'
import type { MakeupDemand, ServiceFeeBreakdown, ServiceFeeEstimate, ServiceFeeRule } from '@makeup-tool/contracts'

const feeRuleSchema = new Schema<ServiceFeeRule>(
{
  version: String,
  currency: { type: String, enum: ['CNY'] },
  consumerRateBps: Number,
  artistRateBps: Number,
}, { _id: false })

const feeBreakdownSchema = new Schema<ServiceFeeBreakdown>(
{
  rule: feeRuleSchema,
  baseAmountCents: Number,
  consumerFeeCents: Number,
  artistFeeCents: Number,
  consumerPayableCents: Number,
  artistReceivableCents: Number,
  platformFeeCents: Number,
}, { _id: false })

const feeEstimateSchema = new Schema<ServiceFeeEstimate>(
{
  basis: { type: String, enum: ['REFERENCE_ONLY'] },
  unitPriceCents: Number,
  priceUnit: String,
  quantity: Number,
  breakdown: feeBreakdownSchema,
}, { _id: false })

const demandSnapshotSchema = new Schema<MakeupDemand>(
{
  areaId: String,
  scene: String,
  style: String,
  budgetPerPerson: Number,
  people: Number,
  date: String,
  finishTime: String,
  needsHair: Boolean,
  onSite: Boolean,
  notes: String,
}, { _id: false })

export interface IBooking {
  artistId: Types.ObjectId; consumerId: Types.ObjectId; publisherUserId: Types.ObjectId
  artistName: string; serviceId: string; serviceName: string; referencePrice: number; priceUnit: string
  consumerName: string; contactPhone: string; startAt: Date; endAt: Date; people: number; location: string; notes: string
  contactConfirmed: boolean; archiveConsent: boolean; status: 'REQUESTED' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'COMPLETED'; statusReason?: string
  requestExpiresAt: Date; reminderQueuedAt?: Date; createdAt: Date; updatedAt: Date
  feeRule?: ServiceFeeRule
  feeEstimate?: ServiceFeeEstimate | null
  paymentStatus?: 'NOT_ENABLED'
  demandSnapshot?: MakeupDemand
  consentReceiptId?: string
  providerConsentReceiptId?: string
}
const bookingSchema = new Schema<IBooking>({
  artistId: { type: Schema.Types.ObjectId, ref: 'ArtistProfile', required: true, index: true }, consumerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true }, publisherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  artistName: { type: String, required: true, maxlength: 30 }, serviceId: { type: String, required: true, maxlength: 80 }, serviceName: { type: String, required: true, maxlength: 40 }, referencePrice: { type: Number, min: 0 }, priceUnit: { type: String, maxlength: 10 },
  consumerName: { type: String, required: true, maxlength: 40 }, contactPhone: { type: String, required: true, maxlength: 30 }, startAt: { type: Date, required: true }, endAt: { type: Date, required: true }, people: { type: Number, min: 1, max: 100 }, location: { type: String, maxlength: 120 }, notes: { type: String, maxlength: 500 },
  contactConfirmed: { type: Boolean, required: true }, archiveConsent: { type: Boolean, default: false }, status: { type: String, enum: ['REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'COMPLETED'], default: 'REQUESTED', index: true }, statusReason: { type: String, maxlength: 300 }, requestExpiresAt: { type: Date, required: true, index: true },
  reminderQueuedAt: Date,
  feeRule: feeRuleSchema,
  feeEstimate: { type: feeEstimateSchema, default: null },
  paymentStatus: { type: String, enum: ['NOT_ENABLED'] },
  demandSnapshot: demandSnapshotSchema,
  consentReceiptId: String,
  providerConsentReceiptId: String,
}, { timestamps: true, versionKey: false })
bookingSchema.index({ publisherUserId: 1, startAt: 1, status: 1 })
bookingSchema.index({ consumerId: 1, startAt: -1 })

export interface IAvailability { artistId: Types.ObjectId; publisherUserId: Types.ObjectId; startAt: Date; endAt: Date; note: string; createdAt: Date; updatedAt: Date }
const availabilitySchema = new Schema<IAvailability>({ artistId: { type: Schema.Types.ObjectId, required: true, index: true }, publisherUserId: { type: Schema.Types.ObjectId, required: true, index: true }, startAt: { type: Date, required: true }, endAt: { type: Date, required: true }, note: { type: String, default: '', maxlength: 150 } }, { timestamps: true, versionKey: false })

/** A unique document per artist and 15-minute slot is the database concurrency barrier. */
export interface IScheduleSlot { artistId: Types.ObjectId; at: Date; ownerType: 'BOOKING' | 'BLOCK'; ownerId: Types.ObjectId }
const slotSchema = new Schema<IScheduleSlot>({ artistId: { type: Schema.Types.ObjectId, required: true }, at: { type: Date, required: true }, ownerType: { type: String, enum: ['BOOKING', 'BLOCK'], required: true }, ownerId: { type: Schema.Types.ObjectId, required: true, index: true } }, { versionKey: false })
slotSchema.index({ artistId: 1, at: 1 }, { unique: true })

export interface IClientRecord { publisherUserId: Types.ObjectId; sourceBookingId?: Types.ObjectId; name: string; phone: string; wechatId: string; preferences: string; preparationNotes: string; consentConfirmed: boolean; createdAt: Date; updatedAt: Date }
const clientSchema = new Schema<IClientRecord>({ publisherUserId: { type: Schema.Types.ObjectId, required: true, index: true }, sourceBookingId: { type: Schema.Types.ObjectId, ref: 'Booking' }, name: { type: String, required: true, maxlength: 40 }, phone: { type: String, default: '', maxlength: 30 }, wechatId: { type: String, default: '', maxlength: 60 }, preferences: { type: String, default: '', maxlength: 500 }, preparationNotes: { type: String, default: '', maxlength: 500 }, consentConfirmed: { type: Boolean, required: true } }, { timestamps: true, versionKey: false })
clientSchema.index({ publisherUserId: 1, sourceBookingId: 1 }, { unique: true, partialFilterExpression: { sourceBookingId: { $exists: true } } })

export interface INotification { userId: Types.ObjectId; bookingId?: Types.ObjectId; campaignId?: Types.ObjectId; kind: 'BOOKING_NEW' | 'BOOKING_STATUS' | 'REMINDER' | 'CAMPAIGN'; title: string; body: string; readAt?: Date; dedupeKey: string; createdAt: Date }
const notificationSchema = new Schema<INotification>({ userId: { type: Schema.Types.ObjectId, required: true, index: true }, bookingId: { type: Schema.Types.ObjectId }, campaignId: { type: Schema.Types.ObjectId }, kind: { type: String, enum: ['BOOKING_NEW', 'BOOKING_STATUS', 'REMINDER', 'CAMPAIGN'], required: true }, title: { type: String, required: true, maxlength: 80 }, body: { type: String, required: true, maxlength: 500 }, readAt: Date, dedupeKey: { type: String, required: true, unique: true }, createdAt: { type: Date, default: Date.now } }, { versionKey: false })
notificationSchema.index({ userId: 1, createdAt: -1 })

export interface IReminderGrant { userId: Types.ObjectId; bookingId: Types.ObjectId; templateId: string; acceptedAt: Date; dueAt: Date; status: 'WAITING' | 'CLAIMED' | 'SENT' | 'FAILED' | 'SKIPPED'; attemptedAt?: Date; handledAt?: Date }
const grantSchema = new Schema<IReminderGrant>({ userId: { type: Schema.Types.ObjectId, required: true }, bookingId: { type: Schema.Types.ObjectId, required: true }, templateId: { type: String, required: true }, acceptedAt: { type: Date, required: true }, dueAt: { type: Date, required: true, index: true }, status: { type: String, enum: ['WAITING', 'CLAIMED', 'SENT', 'FAILED', 'SKIPPED'], default: 'WAITING' }, attemptedAt: Date, handledAt: Date }, { versionKey: false })
grantSchema.index({ userId: 1, bookingId: 1 }, { unique: true })

export interface ICampaign { title: string; areaId: string; scene: string; date: string; people: number; budgetPerPerson?: number; description: string; sponsorName: string; isSponsored: boolean; status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'; assignedArtistIds: Types.ObjectId[]; createdBy: Types.ObjectId; createdAt: Date; updatedAt: Date }
const campaignSchema = new Schema<ICampaign>({ title: { type: String, required: true, maxlength: 60 }, areaId: { type: String, required: true, maxlength: 80 }, scene: { type: String, required: true, maxlength: 30 }, date: { type: String, required: true, maxlength: 10 }, people: { type: Number, min: 1, max: 10000 }, budgetPerPerson: { type: Number, min: 0, max: 100000 }, description: { type: String, required: true, maxlength: 1000 }, sponsorName: { type: String, default: '', maxlength: 80 }, isSponsored: { type: Boolean, default: false }, status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'CLOSED'], default: 'DRAFT', index: true }, assignedArtistIds: { type: [Schema.Types.ObjectId], ref: 'ArtistProfile', default: [] }, createdBy: { type: Schema.Types.ObjectId, required: true } }, { timestamps: true, versionKey: false })

function reuse<T>(name: string, schema: Schema<T>, collection: string): Model<T> { return (mongoose.models[name] as Model<T> | undefined) ?? model<T>(name, schema, collection) }
export const BookingModel = reuse('Booking', bookingSchema, 'bookings')
export const AvailabilityModel = reuse('Availability', availabilitySchema, 'availabilityBlocks')
export const ScheduleSlotModel = reuse('ScheduleSlot', slotSchema, 'scheduleSlots')
export const ClientRecordModel = reuse('ClientRecord', clientSchema, 'clientRecords')
export const NotificationModel = reuse('PlatformNotification', notificationSchema, 'platformNotifications')
export const ReminderGrantModel = reuse('ReminderGrant', grantSchema, 'reminderGrants')
export const CampaignModel = reuse('Campaign', campaignSchema, 'campaigns')

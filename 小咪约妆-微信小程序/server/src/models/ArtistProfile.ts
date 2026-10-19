import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IArtistProfile {
  userId: Types.ObjectId
  serviceGenderScope?: 'same_gender' | 'all'
  displayName: string
  avatar: string
  bio: string
  areaIds: string[]
  styles: string[]
  scenes: string[]
  referencePrice: number
  rating?: number
  services: Array<{ id: string; name: string; description: string; referencePrice: number; priceUnit: string; durationMinutes?: number; inclusions?: string[]; supportsOnSite?: boolean; maxPeople?: number }>
  serviceNotes: string
  contacts: { wechatId: string; phone: string; showWechat: boolean; showPhone: boolean; contactConsentAt?: Date; contactUpdatedAt?: Date }
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN' | 'DISABLED'
  rejectReason?: string
  disabled: boolean
  isDemo: boolean
  createdAt: Date
  updatedAt: Date
  reservationRevision?: number
}

const serviceSchema = new Schema({ id: String, name: String, description: String, referencePrice: Number, priceUnit: String, durationMinutes: { type: Number, min: 1, max: 1440 }, inclusions: { type: [String], default: undefined }, supportsOnSite: Boolean, maxPeople: { type: Number, min: 1, max: 1000 } }, { _id: false })
const contactSchema = new Schema({ wechatId: { type: String, default: '' }, phone: { type: String, default: '' }, showWechat: { type: Boolean, default: false }, showPhone: { type: Boolean, default: false }, contactConsentAt: Date, contactUpdatedAt: Date }, { _id: false })
const artistProfileSchema = new Schema<IArtistProfile>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  serviceGenderScope: { type: String, enum: ['same_gender', 'all'], required: false },
  displayName: { type: String, default: '', trim: true, maxlength: 30 }, avatar: { type: String, default: '' }, bio: { type: String, default: '', trim: true, maxlength: 300 },
  areaIds: { type: [String], required: true, index: true }, styles: { type: [String], required: true, index: true }, scenes: { type: [String], required: true, index: true },
  referencePrice: { type: Number, required: true, min: 0, max: 100000 }, rating: { type: Number, min: 0, max: 5 }, services: { type: [serviceSchema], required: true }, serviceNotes: { type: String, default: '', maxlength: 300 },
  contacts: { type: contactSchema, required: true }, status: { type: String, enum: ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'HIDDEN', 'DISABLED'], default: 'DRAFT', index: true },
  rejectReason: { type: String, maxlength: 500 }, disabled: { type: Boolean, default: false, index: true }, isDemo: { type: Boolean, default: false },
  reservationRevision: { type: Number, default: 0 },
}, { timestamps: true, versionKey: false })
artistProfileSchema.index({ status: 1, disabled: 1, updatedAt: -1 })
export const ArtistProfileModel: Model<IArtistProfile> = (mongoose.models.ArtistProfile as Model<IArtistProfile> | undefined) ?? model<IArtistProfile>('ArtistProfile', artistProfileSchema, 'artistProfiles')

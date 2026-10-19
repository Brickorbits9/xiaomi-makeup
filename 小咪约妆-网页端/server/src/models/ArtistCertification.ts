import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IArtistCertification {
  userId: Types.ObjectId
  realName: string
  avatar: string
  bio: string
  bioDeleted: boolean
  idCardImages: string[]
  certificateImages: string[]
  portfolio: string[]
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  rejectReason?: string
  reviewerId?: Types.ObjectId
  reviewedAt?: Date
  createdTime: Date
  updatedTime: Date
}

const certificationSchema = new Schema<IArtistCertification>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  realName: { type: String, required: true, trim: true, maxlength: 50 },
  avatar: { type: String, required: true },
  bio: { type: String, required: true, trim: true, maxlength: 500 },
  bioDeleted: { type: Boolean, default: false, index: true },
  idCardImages: { type: [String], required: true },
  certificateImages: { type: [String], required: true },
  portfolio: { type: [String], required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
  rejectReason: { type: String, maxlength: 500 },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'Admin' },
  reviewedAt: Date,
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

certificationSchema.index({ status: 1, createdTime: -1 })

export const ArtistCertificationModel: Model<IArtistCertification> = (mongoose.models.ArtistCertification as Model<IArtistCertification> | undefined) ?? model<IArtistCertification>('ArtistCertification', certificationSchema)

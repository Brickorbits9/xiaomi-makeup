import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IArtwork {
  artistId: Types.ObjectId
  images: string[]
  description: string
  price: number
  serviceType: 'WEDDING' | 'PORTRAIT' | 'DAILY' | 'EVENT'
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  rejectReason?: string
  deleted: boolean
  reportCount: number
  reviewerId?: Types.ObjectId
  reviewedAt?: Date
  createdTime: Date
  updatedTime: Date
}

const artworkSchema = new Schema<IArtwork>({
  artistId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  images: { type: [String], required: true },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  price: { type: Number, required: true, min: 0, max: 999999 },
  serviceType: { type: String, enum: ['WEDDING', 'PORTRAIT', 'DAILY', 'EVENT'], required: true, index: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
  rejectReason: { type: String, maxlength: 500 },
  deleted: { type: Boolean, default: false, index: true },
  reportCount: { type: Number, default: 0, min: 0 },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'Admin' },
  reviewedAt: Date,
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

artworkSchema.index({ deleted: 1, status: 1, createdTime: -1 })
artworkSchema.index({ artistId: 1, createdTime: -1 })

export const ArtworkModel: Model<IArtwork> = (mongoose.models.Artwork as Model<IArtwork> | undefined) ?? model<IArtwork>('Artwork', artworkSchema)

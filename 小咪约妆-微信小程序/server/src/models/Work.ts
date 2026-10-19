import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IWork {
  artistId: Types.ObjectId
  image: string
  title: string
  description: string
  tags: string[]
  style: string
  scene: string
  areaId: string
  referencePrice: number
  favoriteCount: number
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN' | 'DISABLED'
  rejectReason?: string
  rightsConfirmed: boolean
  isDemo: boolean
  createdAt: Date
  updatedAt: Date
}
const workSchema = new Schema<IWork>({
  artistId: { type: Schema.Types.ObjectId, ref: 'ArtistProfile', required: true, index: true }, image: { type: String, default: '' }, title: { type: String, default: '', trim: true, maxlength: 40 },
  description: { type: String, default: '', trim: true, maxlength: 500 }, tags: { type: [String], default: [] }, style: { type: String, default: '', index: true }, scene: { type: String, default: '', index: true },
  areaId: { type: String, default: '', index: true }, referencePrice: { type: Number, required: true, min: 0, max: 100000 },
  favoriteCount: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'HIDDEN', 'DISABLED'], default: 'DRAFT', index: true }, rejectReason: { type: String, maxlength: 500 },
  rightsConfirmed: { type: Boolean, required: true }, isDemo: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })
workSchema.index({ status: 1, areaId: 1, createdAt: -1 })
export const WorkModel: Model<IWork> = (mongoose.models.Work as Model<IWork> | undefined) ?? model<IWork>('Work', workSchema, 'works')

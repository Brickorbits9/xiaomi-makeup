import mongoose, { Schema, model, type Model } from 'mongoose'

export interface IAdmin {
  username: string
  passwordHash: string
  status: 'ACTIVE' | 'DISABLED'
  lastLoginAt?: Date
  createdTime: Date
  updatedTime: Date
}

const adminSchema = new Schema<IAdmin>({
  username: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
  lastLoginAt: Date,
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

export const AdminModel: Model<IAdmin> = (mongoose.models.Admin as Model<IAdmin> | undefined) ?? model<IAdmin>('Admin', adminSchema)

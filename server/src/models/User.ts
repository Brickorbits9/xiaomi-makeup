import mongoose, { Schema, model, type Model } from 'mongoose'

export interface IUser {
  openid: string
  nickname: string
  avatar: string
  phone?: string
  role: 'CONSUMER' | 'ARTIST' | 'ADMIN'
  status: 'NORMAL' | 'FROZEN' | 'DEACTIVATED'
  createdTime: Date
  updatedTime: Date
  deletedAt?: Date
}

const userSchema = new Schema<IUser>({
  openid: { type: String, required: true, unique: true, trim: true, index: true },
  nickname: { type: String, required: true, trim: true, maxlength: 50 },
  avatar: { type: String, default: '' },
  phone: { type: String, trim: true, maxlength: 30 },
  role: { type: String, enum: ['CONSUMER', 'ARTIST', 'ADMIN'], default: 'CONSUMER', index: true },
  status: { type: String, enum: ['NORMAL', 'FROZEN', 'DEACTIVATED'], default: 'NORMAL', index: true },
  deletedAt: Date,
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

userSchema.index({ createdTime: -1 })

export const UserModel: Model<IUser> = (mongoose.models.User as Model<IUser> | undefined) ?? model<IUser>('User', userSchema)

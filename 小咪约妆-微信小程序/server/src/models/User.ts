import mongoose, { Schema, model, type Model } from 'mongoose'
import type { PersonalProfile } from '@makeup-tool/contracts'

export interface IUser {
  openid: string
  role: 'PUBLISHER' | 'ADMIN' | 'CONSUMER' | 'ARTIST'
  status: 'ACTIVE' | 'DISABLED' | 'NORMAL' | 'FROZEN' | 'DEACTIVATED'
  createdAt: Date
  updatedAt: Date
  /** 旧版本兼容字段；新流程不采集。 */
  nickname?: string
  avatar?: string
  phone?: string
  phoneVerifiedAt?: Date
  lastLoginAt?: Date
  disabledReason?: string
  reservationRevision?: number
  personalProfile?: Omit<PersonalProfile, 'updatedAt'> & { updatedAt: Date }
}

const personalProfileSchema = new Schema({
  gender: { type: String, enum: ['male', 'female'], required: false },
  nickname: { type: String, required: true, trim: true, validate: { validator: (value: string) => Array.from(value).length >= 2 && Array.from(value).length <= 20, message: '昵称需为2至20个字' } },
  avatar: { type: String, default: '', trim: true, maxlength: 1000 },
  bio: { type: String, default: '', trim: true, validate: { validator: (value: string) => Array.from(value).length <= 80, message: '个人简介不可超过80个字' } },
  updatedAt: { type: Date, required: true },
}, { _id: false, versionKey: false })

const userSchema = new Schema<IUser>({
  openid: { type: String, required: true, unique: true, trim: true, index: true },
  role: { type: String, enum: ['PUBLISHER', 'ADMIN', 'CONSUMER', 'ARTIST'], default: 'PUBLISHER', index: true },
  status: { type: String, enum: ['ACTIVE', 'DISABLED', 'NORMAL', 'FROZEN', 'DEACTIVATED'], default: 'ACTIVE', index: true },
  nickname: { type: String, trim: true, maxlength: 50 },
  avatar: { type: String, trim: true },
  phone: { type: String, trim: true, maxlength: 30 },
  phoneVerifiedAt: Date,
  lastLoginAt: { type: Date, index: true },
  disabledReason: { type: String, maxlength: 300 },
  reservationRevision: { type: Number, default: 0 },
  personalProfile: { type: personalProfileSchema, required: false, default: undefined },
}, { timestamps: true, versionKey: false })
// Phone codes are validated before writing. Legacy unverified phone fields are outside this constraint.
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phoneVerifiedAt: { $exists: true }, phone: { $type: 'string' } } })

export const UserModel: Model<IUser> = (mongoose.models.User as Model<IUser> | undefined) ?? model<IUser>('User', userSchema, 'users')

import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface ISystemSetting {
  key: string
  value: unknown
  description: string
  updatedBy?: Types.ObjectId
  createdTime: Date
  updatedTime: Date
}

const systemSettingSchema = new Schema<ISystemSetting>({
  key: { type: String, required: true, unique: true, index: true },
  value: { type: Schema.Types.Mixed, required: true },
  description: { type: String, default: '', maxlength: 500 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

export const SystemSettingModel: Model<ISystemSetting> = (mongoose.models.SystemSetting as Model<ISystemSetting> | undefined) ?? model<ISystemSetting>('SystemSetting', systemSettingSchema)

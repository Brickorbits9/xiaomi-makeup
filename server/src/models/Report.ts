import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IReport {
  reportUser: Types.ObjectId
  targetType: 'ARTWORK' | 'PROFILE' | 'COMMENT'
  targetId: string
  reason: 'SEXUAL_CONTENT' | 'FALSE_INFORMATION' | 'STOLEN_WORK' | 'FRAUD' | 'OTHER'
  description?: string
  status: 'PENDING' | 'RESOLVED' | 'IGNORED'
  handledBy?: Types.ObjectId
  handledAt?: Date
  createdTime: Date
  updatedTime: Date
}

const reportSchema = new Schema<IReport>({
  reportUser: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  targetType: { type: String, enum: ['ARTWORK', 'PROFILE', 'COMMENT'], required: true, index: true },
  targetId: { type: String, required: true, index: true },
  reason: { type: String, enum: ['SEXUAL_CONTENT', 'FALSE_INFORMATION', 'STOLEN_WORK', 'FRAUD', 'OTHER'], required: true },
  description: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['PENDING', 'RESOLVED', 'IGNORED'], default: 'PENDING', index: true },
  handledBy: { type: Schema.Types.ObjectId, ref: 'Admin' },
  handledAt: Date,
}, { timestamps: { createdAt: 'createdTime', updatedAt: 'updatedTime' }, versionKey: false })

reportSchema.index({ status: 1, createdTime: -1 })
reportSchema.index({ reportUser: 1, targetType: 1, targetId: 1 }, { unique: true })

export const ReportModel: Model<IReport> = (mongoose.models.Report as Model<IReport> | undefined) ?? model<IReport>('Report', reportSchema)

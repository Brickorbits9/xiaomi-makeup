import mongoose, { Schema, model, type Model, type Types } from 'mongoose'

export interface IAuditLog {
  adminId: Types.ObjectId
  action: string
  targetType: string
  targetId: string
  before?: unknown
  after?: unknown
  reason?: string
  createdTime: Date
}

const auditLogSchema = new Schema<IAuditLog>({
  adminId: { type: Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
  action: { type: String, required: true, index: true },
  targetType: { type: String, required: true },
  targetId: { type: String, required: true },
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
  reason: { type: String, maxlength: 500 },
  createdTime: { type: Date, default: Date.now, index: true },
}, { versionKey: false })

export const AuditLogModel: Model<IAuditLog> = (mongoose.models.AuditLog as Model<IAuditLog> | undefined) ?? model<IAuditLog>('AuditLog', auditLogSchema)

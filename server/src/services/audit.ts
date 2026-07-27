import { Types } from 'mongoose'
import { AuditLogModel } from '../models/AuditLog.js'

export async function writeAudit(input: {
  adminId: string
  action: string
  targetType: string
  targetId: string
  before?: unknown
  after?: unknown
  reason?: string
}): Promise<void> {
  await AuditLogModel.create({
    adminId: new Types.ObjectId(input.adminId),
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    ...(input.before === undefined ? {} : { before: input.before }),
    ...(input.after === undefined ? {} : { after: input.after }),
    ...(input.reason === undefined ? {} : { reason: input.reason }),
  })
}

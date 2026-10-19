import { ErrorCode, FeedbackReason, FeedbackStatus, type FeedbackTargetType } from '@makeup-tool/contracts'
import { AppError, createMain, db, stringField } from '../../shared/runtime'
export const main = createMain(async (action, payload) => {
  if (action !== 'create') throw new AppError(ErrorCode.VALIDATION_ERROR, '反馈操作不正确')
  const targetType = stringField(payload, 'targetType') as FeedbackTargetType; const reason = stringField(payload, 'reason') as FeedbackReason; const description = stringField(payload, 'description')
  const targetId = stringField(payload, 'targetId', targetType !== 'APP')
  if (!['WORK', 'ARTIST', 'APP'].includes(targetType) || !Object.values(FeedbackReason).includes(reason) || description.length < 4 || description.length > 500 || targetId.length > 100) throw new AppError(ErrorCode.VALIDATION_ERROR, '反馈参数不正确')
  const createdAt = new Date().toISOString(); const id = `report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  await db.collection('feedbackReports').doc(id).set({ data: { id, targetType, ...(targetId ? { targetId } : {}), reason, description, status: FeedbackStatus.PENDING, createdAt, updatedAt: createdAt } })
  return { id, targetType, ...(targetId ? { targetId } : {}), reason, description, status: FeedbackStatus.PENDING, createdAt, updatedAt: createdAt }
})

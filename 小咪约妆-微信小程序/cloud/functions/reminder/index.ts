import cloud from 'wx-server-sdk'
import { ErrorCode, UserRole } from '@makeup-tool/contracts'
import { AppError, createMain, fail, ok, requestId, requireBoundPhone, requireRole, type FunctionContext, type FunctionEvent } from '../../shared/runtime'
import { runReminders } from '../../shared/reminders'

const manual = createMain(async (action) => { const admin = await requireRole(UserRole.ADMIN); requireBoundPhone(admin); if (action !== 'run') throw new AppError(ErrorCode.VALIDATION_ERROR, '提醒操作不正确'); return runReminders() })
export async function main(event: FunctionEvent, context: FunctionContext) {
  const source = (cloud.getWXContext() as { SOURCE?: string }).SOURCE
  if (source !== 'wx_trigger') return manual(event, context)
  const id = requestId(context)
  try { return ok(await runReminders(), id) } catch (error) { return fail(error, id) }
}

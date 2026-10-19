import cloud from 'wx-server-sdk'
import { ErrorCode, UserRole } from '@makeup-tool/contracts'
import { AppError, createMain, fail, ok, requestId, requireVerifiedIdentity, requireRole, type FunctionContext, type FunctionEvent } from '../../shared/runtime'
import { runReminders } from '../../shared/reminders'
import { trustedTimerSource } from '../../shared/timerSource'

const manual = createMain(async (action) => { const admin = await requireRole(UserRole.ADMIN); requireVerifiedIdentity(admin); if (action !== 'run') throw new AppError(ErrorCode.VALIDATION_ERROR, '提醒操作不正确'); return runReminders() })
export async function main(event: FunctionEvent, context: FunctionContext) {
  const source = (cloud.getWXContext() as { SOURCE?: string }).SOURCE
  if (!trustedTimerSource(source)) return manual(event, context)
  const id = requestId(context)
  try { return ok(await runReminders(), id) } catch (error) { return fail(error, id) }
}

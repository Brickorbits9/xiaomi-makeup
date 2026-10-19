import { ErrorCode, UserRole } from '@makeup-tool/contracts'
import { AppError, createMain, currentIdentity, currentUser, requireVerifiedIdentity, requireRole } from '../../shared/runtime'
import { parseBrowserMetric, readAnalyticsSummary, reportBrowserMetric } from '../../shared/analytics'

export const main = createMain(async (action, payload) => {
  if (action === 'summary') {
    const user = await requireRole(UserRole.ADMIN)
    requireVerifiedIdentity(user)
    return readAnalyticsSummary(payload.days === undefined ? 7 : Number(payload.days))
  }
  if (action !== 'report') throw new AppError(ErrorCode.VALIDATION_ERROR, '统计操作不正确')
  const metric = parseBrowserMetric(payload)
  const identity = await currentIdentity()
  let user
  try { user = await currentUser() }
  catch (error) { if (!(error instanceof AppError) || error.code !== ErrorCode.AUTH_REQUIRED) throw error }
  // Administrative traffic does not inflate the customer funnel.
  if (user?.role === UserRole.ADMIN) return { accepted: false }
  if (metric.type === 'contact_click') {
    if (!user) throw new AppError(ErrorCode.AUTH_REQUIRED, '请先登录')
    requireVerifiedIdentity(user)
  }
  return reportBrowserMetric(identity.subject, metric, user?.id)
})

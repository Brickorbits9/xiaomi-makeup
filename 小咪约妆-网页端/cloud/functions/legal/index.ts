import { ErrorCode } from '@makeup-tool/contracts'
import { AppError, createMain, currentUser, stringField } from '../../shared/runtime'
import { createLegalConsent, legalServiceStatus, withdrawLegalConsent } from '../../shared/legalConsent'

export const main = createMain(async (action, payload) =>
{
  if (action === 'status') return legalServiceStatus()
  const user = await currentUser()
  if (action === 'create') return createLegalConsent(payload, user.id)
  if (action === 'withdraw') return withdrawLegalConsent(stringField(payload, 'id'), user.id)
  throw new AppError(ErrorCode.VALIDATION_ERROR, '授权操作不正确')
})

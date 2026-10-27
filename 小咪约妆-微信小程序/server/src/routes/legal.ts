import { Router } from 'express'
import { asyncHandler, routeParam, sendData } from '../lib/http.js'
import { requireUser } from '../middleware/auth.js'
import { createLegalConsent, legalServiceStatus, withdrawLegalConsent } from '../services/legalConsent.js'

const router = Router()
router.get('/status', (_req, res) => sendData(res, legalServiceStatus()))
router.post('/consents', requireUser, asyncHandler(async (req, res) =>
{
  sendData(res, await createLegalConsent(req.body, req.auth!.subject), 201)
}))
router.post('/consents/:id/withdraw', requireUser, asyncHandler(async (req, res) =>
{
  sendData(res, await withdrawLegalConsent(routeParam(req, 'id'), req.auth!.subject))
}))
export default router

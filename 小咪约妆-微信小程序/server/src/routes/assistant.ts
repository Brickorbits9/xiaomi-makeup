import { Router } from 'express'
import { assistantStatus, generateStylePlanWithAssistant, normalizeAssistantCatalog, normalizeStyleAgentRequest, parseDemandWithAssistant } from '@makeup-tool/validation'
import { env } from '../config/env.js'
import { AppError, asyncHandler, sendData } from '../lib/http.js'
import { requireUser } from '../middleware/auth.js'
import { legalServiceStatus, useLegalConsent } from '../services/legalConsent.js'

function provider()
{
  return { baseUrl: env.AI_API_BASE_URL, apiKey: env.DEEPSEEK_API_KEY, model: env.AI_MODEL, timeoutMs: env.AI_TIMEOUT_MS }
}

export function createAssistantRoutes(options: { gateway?: boolean } = {})
{
  const router = Router()
  router.get('/status', (_req, res) =>
  {
    const status = assistantStatus(provider())
    const configured = !options.gateway && legalServiceStatus().aiReady && status.configured
    sendData(res, { configured, mode: configured ? 'ai' : 'rules' })
  })
  router.post('/parse', (req, res, next) =>
  {
    if (options.gateway && req.body?.useAi === true) return next(new AppError(403, 'LEGAL_CONSENT_REQUIRED', '独立演示网关仅支持本地需求整理'))
    if (req.body?.useAi === true) return void requireUser(req, res, next)
    next()
  }, asyncHandler(async (req, res) =>
  {
    const text = req.body?.text
    if (typeof text !== 'string' || !text.trim() || text.length > 500) throw new AppError(400, 'VALIDATION_ERROR', '请填写 1—500 字的需求')
    let config
    try
    {
      config = normalizeAssistantCatalog(req.body?.config)
    }
    catch
    {
      throw new AppError(400, 'VALIDATION_ERROR', '需求选项格式不正确')
    }
    if (req.body?.useAi === true) await useLegalConsent(req.body.consentReceiptId, 'STYLE_AI_SUMMARY', req.auth!.subject)
    const configProvider = req.body?.useAi === true ? provider() : { baseUrl: '', apiKey: '', model: '' }
    sendData(res, await parseDemandWithAssistant(text, config, configProvider))
  }))
  router.post('/style', (req, res, next) =>
  {
    if (options.gateway) return next(new AppError(403, 'LEGAL_CONSENT_REQUIRED', '独立演示网关不提供远程妆造分析，请使用页面本地建议'))
    return void requireUser(req, res, next)
  }, asyncHandler(async (req, res) =>
  {
    let request
    try
    {
      request = normalizeStyleAgentRequest(req.body)
    }
    catch (error)
    {
      throw new AppError(400, 'VALIDATION_ERROR', error instanceof Error ? error.message : '妆造建议请求不正确')
    }
    if (request.useAi) await useLegalConsent(request.consentReceiptId, 'STYLE_AI_SUMMARY', req.auth!.subject)
    sendData(res, await generateStylePlanWithAssistant(request, provider()))
  }))
  return router
}

export default createAssistantRoutes()

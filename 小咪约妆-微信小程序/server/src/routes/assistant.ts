import { Router } from 'express'
import { assistantStatus, generateStylePlanWithAssistant, normalizeAssistantCatalog, normalizeStyleAgentRequest, parseDemandWithAssistant } from '@makeup-tool/validation'
import { env } from '../config/env.js'
import { AppError, asyncHandler, sendData } from '../lib/http.js'

const router = Router()
function provider() { return { baseUrl: env.AI_API_BASE_URL, apiKey: env.DEEPSEEK_API_KEY, model: env.AI_MODEL, timeoutMs: env.AI_TIMEOUT_MS } }
router.get('/status', (_req, res) => sendData(res, assistantStatus(provider())))
router.post('/parse', asyncHandler(async (req, res) => {
  const text = req.body?.text
  if (typeof text !== 'string' || !text.trim() || text.length > 500) throw new AppError(400, 'VALIDATION_ERROR', '请填写 1—500 字的需求')
  let config
  try { config = normalizeAssistantCatalog(req.body?.config) } catch { throw new AppError(400, 'VALIDATION_ERROR', '需求选项格式不正确') }
  const configProvider = req.body?.useAi === true ? provider() : { baseUrl: '', apiKey: '', model: '' }
  sendData(res, await parseDemandWithAssistant(text, config, configProvider))
}))
router.post('/style', asyncHandler(async (req, res) => {
  let request
  try { request = normalizeStyleAgentRequest(req.body) } catch (error) { throw new AppError(400, 'VALIDATION_ERROR', error instanceof Error ? error.message : '妆造建议请求不正确') }
  sendData(res, await generateStylePlanWithAssistant(request, provider()))
}))
export default router

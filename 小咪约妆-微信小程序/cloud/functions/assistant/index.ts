import { ErrorCode } from '@makeup-tool/contracts'
import { assistantStatus, buildStylePlanLocally, generateStylePlanWithAssistant, normalizeAssistantCatalog, normalizeStyleAgentRequest, parseDemandWithAssistant } from '@makeup-tool/validation'
import { AppError, createMain, currentUser, stringField } from '../../shared/runtime'
import { reserveAssistantUsage } from '../../shared/assistantUsage'
import { legalServiceStatus, useLegalConsent } from '../../shared/legalConsent'

function provider()
{
  return { baseUrl: process.env.AI_API_BASE_URL || 'https://api.deepseek.com', apiKey: process.env.DEEPSEEK_API_KEY || '', model: process.env.AI_MODEL || 'deepseek-flash', timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 12000 }
}

export const main = createMain(async (action, payload) =>
{
  if (action === 'status')
  {
    const configured = legalServiceStatus().aiReady && assistantStatus(provider()).configured
    return { configured, mode: configured ? 'ai' : 'rules' }
  }
  if (action === 'style')
  {
    let request
    try
    {
      request = normalizeStyleAgentRequest(payload)
    }
    catch (error)
    {
      throw new AppError(ErrorCode.VALIDATION_ERROR, error instanceof Error ? error.message : '妆造建议请求不正确')
    }
    const configuredProvider = provider()
    if (request.useAi)
    {
      const user = await currentUser()
      await useLegalConsent(request.consentReceiptId, 'STYLE_AI_SUMMARY', user.id)
      if (assistantStatus(configuredProvider).configured && buildStylePlanLocally(request).recommendations.length > 0) await reserveAssistantUsage()
    }
    return generateStylePlanWithAssistant(request, configuredProvider)
  }
  if (action !== 'parse') throw new AppError(ErrorCode.VALIDATION_ERROR, '未知需求助手操作')
  const text = stringField(payload, 'text')
  if (text.length > 500) throw new AppError(ErrorCode.VALIDATION_ERROR, '需求不能超过 500 字')
  let config
  try
  {
    config = normalizeAssistantCatalog(payload.config)
  }
  catch
  {
    throw new AppError(ErrorCode.VALIDATION_ERROR, '需求选项格式不正确')
  }
  const configuredProvider = payload.useAi === true ? provider() : { baseUrl: '', apiKey: '', model: '' }
  if (payload.useAi === true)
  {
    const user = await currentUser()
    await useLegalConsent(payload.consentReceiptId, 'STYLE_AI_SUMMARY', user.id)
    if (assistantStatus(configuredProvider).configured) await reserveAssistantUsage()
  }
  return parseDemandWithAssistant(text, config, configuredProvider)
})

import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { getLegalDocument, LEGAL_DOCUMENTS } from './legalDocuments'
import { assertLegalConsentContext, assertLegalConsentReceipt, DEMO_LEGAL_SERVICE_STATUS, getLegalServiceStatus, hashLegalServiceContext, normalizeLegalConsentInput } from './legalConsent'

const environment = { LEGAL_OPERATOR_NAME: '测试主体', LEGAL_CONTACT: 'test@example.test', LEGAL_AI_PROVIDER_NAME: 'DeepSeek', LEGAL_AI_PROVIDER_CONTACT: 'privacy@deepseek.com', LEGAL_AI_DATA_REGION: 'CN', AI_API_BASE_URL: 'https://api.deepseek.com' }
function consentInput()
{
  const document = getLegalDocument('STYLE_AI_SUMMARY')
  return { scene: document.scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: getLegalServiceStatus(environment).serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'web' }
}
function consentReceipt()
{
  return { ...consentInput(), id: 'receipt-a', subjectId: 'account-a', subjectType: 'account', acceptedAt: '2026-10-20T10:00:00.000Z', recordMode: 'server', operatorName: '测试主体', contact: 'test@example.test', aiProviderName: 'DeepSeek', aiProviderContact: 'privacy@deepseek.com', aiDataRegion: 'CN' }
}

describe('分场景法律同意边界', () =>
{
  it('凭证hash对应完整版本正文与三项声明，不能只校验标题', () =>
  {
    for (const document of LEGAL_DOCUMENTS)
    {
      const { contentHash, ...contents } = document
      expect(createHash('sha256').update(JSON.stringify(contents), 'utf8').digest('hex')).toBe(contentHash)
      expect(document.declarations.map(item => item.id)).toEqual(['adult', 'terms', 'data'])
    }
  })
  it('主体上下文hash与标准SHA256互通，公开字段变化即变化', () =>
  {
    for (const operatorName of ['', 'ASCII operator', '小咪约妆测试主体', '妆造🪞'.repeat(50)])
    {
      const status = getLegalServiceStatus({ ...environment, LEGAL_OPERATOR_NAME: operatorName })
      const text = JSON.stringify({ operatorName: status.operatorName, contact: status.contact, recordMode: status.recordMode, aiProviderName: status.aiProviderName, aiProviderContact: status.aiProviderContact, aiDataRegion: status.aiDataRegion })
      expect(status.serviceContextHash).toBe(createHash('sha256').update(text, 'utf8').digest('hex'))
      expect(hashLegalServiceContext(status)).toBe(status.serviceContextHash)
    }
    expect(DEMO_LEGAL_SERVICE_STATUS.serviceContextHash).toMatch(/^[a-f0-9]{64}$/)
    expect(getLegalServiceStatus({ ...environment, LEGAL_CONTACT: 'new@example.test' }).serviceContextHash).not.toBe(getLegalServiceStatus(environment).serviceContextHash)
  })

  it('逐项确认成年、协议和数据处理，并拒绝过期正文及伪造证据字段', () =>
  {
    expect(normalizeLegalConsentInput(consentInput())).toMatchObject({ accepted: true, adultConfirmed: true, dataProcessingConfirmed: true })
    for (const invalid of [{ adultConfirmed: false }, { accepted: false }, { dataProcessingConfirmed: false }, { adultConfirmed: 'true' }, { version: 'old' }, { contentHash: 'forged' }, { scene: 'BOOKING_SERVICE' }, { subjectId: 'forged' }, { acceptedAt: 'forged' }, { serviceContextHash: 'old' }, { photo: 'image' }])
    {
      expect(() => normalizeLegalConsentInput({ ...consentInput(), ...invalid })).toThrow()
    }
  })

  it('运营主体与联系为空关闭正式服务，AI仅允许明确告知且匹配的境内供应商', () =>
  {
    expect(getLegalServiceStatus({})).toMatchObject({ ready: false, aiReady: false, operatorName: '', contact: '' })
    expect(getLegalServiceStatus(environment)).toMatchObject({ ready: true, aiReady: true, aiDataRegion: 'CN' })
    for (const invalid of [{ LEGAL_OPERATOR_NAME: '' }, { LEGAL_CONTACT: '' }, { LEGAL_AI_PROVIDER_NAME: '' }, { LEGAL_AI_PROVIDER_CONTACT: '' }, { LEGAL_AI_DATA_REGION: '' }, { LEGAL_AI_DATA_REGION: 'US' }, { LEGAL_AI_PROVIDER_NAME: 'Other provider' }, { AI_API_BASE_URL: 'https://api.example.test' }, { AI_API_BASE_URL: 'https://api.deepseek.com.evil.test' }, { AI_API_BASE_URL: 'https://api.deepseek.com/custom' }])
    {
      expect(getLegalServiceStatus({ ...environment, ...invalid }).aiReady).toBe(false)
    }
  })

  it('只信任同账户同场景完整服务端凭证，撤回和设备记录不可复用', () =>
  {
    expect(assertLegalConsentReceipt(consentReceipt(), 'STYLE_AI_SUMMARY', 'account-a').id).toBe('receipt-a')
    for (const invalid of [{ subjectId: 'account-b' }, { scene: 'FACE_LOCAL_ANALYSIS' }, { recordMode: 'device-demo' }, { subjectType: 'demo-device' }, { adultConfirmed: false }, { acceptedAt: 'invalid' }, { operatorName: '' }, { aiDataRegion: '' }, { contentHash: 'forged' }, { withdrawnAt: '2026-10-20T11:00:00.000Z' }])
    {
      expect(() => assertLegalConsentReceipt({ ...consentReceipt(), ...invalid }, 'STYLE_AI_SUMMARY', 'account-a')).toThrow()
    }
  })

  it('运营主体或AI接收方变化后要求重新确认', () =>
  {
    const receipt = assertLegalConsentReceipt(consentReceipt(), 'STYLE_AI_SUMMARY', 'account-a')
    expect(() => assertLegalConsentContext(receipt, getLegalServiceStatus(environment))).not.toThrow()
    for (const changed of [{ LEGAL_OPERATOR_NAME: '新主体' }, { LEGAL_CONTACT: 'new@example.test' }, { LEGAL_AI_PROVIDER_CONTACT: 'changed@example.test' }])
    {
      expect(() => assertLegalConsentContext(receipt, getLegalServiceStatus({ ...environment, ...changed }))).toThrow()
    }
  })
})

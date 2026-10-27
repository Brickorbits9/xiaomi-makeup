import type { LegalConsentInput, LegalConsentReceipt, LegalScene } from '@makeup-tool/contracts'
import { DEMO_LEGAL_SERVICE_STATUS, getLegalDocument } from '@makeup-tool/validation'

const receiptKey = 'makeup-tool-legal-consents-v1'
let accountSource: () => { id: string; status: string } | null | undefined = () => null

export function configureLegalAccount(source: typeof accountSource)
{
  accountSource = source
}

function currentSubject()
{
  const account = accountSource()
  if (!account || account.status !== 'ACTIVE') throw new Error('请先登录本人账户后确认协议。')
  return account.id
}

function readReceipts(): LegalConsentReceipt[]
{
  const value = uni.getStorageSync(receiptKey)
  return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && typeof item.subjectId === 'string') : []
}

export function listLocalLegalConsents()
{
  const subjectId = currentSubject()
  return readReceipts().filter(item => item.subjectId === subjectId).map(item => ({ ...item })).reverse()
}

export function rememberLegalConsent(receipt: LegalConsentReceipt)
{
  if (receipt.subjectId !== currentSubject()) throw new Error('账户已切换，请重新确认协议。')
  const records = readReceipts().filter(item => item.id !== receipt.id)
  uni.setStorageSync(receiptKey, [...records, receipt])
  return { ...receipt }
}

export function assertLegalConsentInput(input: LegalConsentInput)
{
  const document = getLegalDocument(input.scene)
  if (!document || input.documentId !== document.id || input.version !== document.version || input.contentHash !== document.contentHash) throw new Error('协议版本已变化，请重新阅读并确认。')
  if (input.accepted !== true || input.adultConfirmed !== true || input.dataProcessingConfirmed !== true) throw new Error('请分别确认年满18周岁、协议条款及数据处理。')
  if (typeof input.serviceContextHash !== 'string' || !/^[a-f0-9]{64}$/.test(input.serviceContextHash)) throw new Error('服务主体告知信息已变化，请重新核对。')
  if (input.clientPlatform !== 'web' && input.clientPlatform !== 'wechat') throw new Error('协议确认平台无效。')
  currentSubject()
}

export function assertActiveLegalConsent(id: string | undefined, scene: LegalScene)
{
  const document = getLegalDocument(scene)
  const receipt = listLocalLegalConsents().find(item => item.id === id)
  if (!receipt || receipt.scene !== scene || receipt.documentId !== document.id || receipt.version !== document.version || receipt.contentHash !== document.contentHash || !/^[a-f0-9]{64}$/.test(receipt.serviceContextHash || '') || receipt.withdrawnAt || receipt.accepted !== true || receipt.adultConfirmed !== true || receipt.dataProcessingConfirmed !== true) throw new Error('请重新阅读并单独同意本次协议。')
  if (scene === 'BOOKING_SERVICE' && receipt.bookingId) throw new Error('本次协议已用于另一预约，请重新确认。')
  return receipt
}

export function createDemoLegalConsent(input: LegalConsentInput): LegalConsentReceipt
{
  assertLegalConsentInput(input)
  if (input.serviceContextHash !== DEMO_LEGAL_SERVICE_STATUS.serviceContextHash) throw new Error('演示告知信息已变化，请重新确认。')
  if (input.scene === 'STYLE_AI_SUMMARY') throw new Error('本机演示不发送远程AI请求，可使用本地规则。')
  return rememberLegalConsent({ ...input, id: `device-consent-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, subjectId: currentSubject(), subjectType: 'demo-device', acceptedAt: new Date().toISOString(), recordMode: 'device-demo', operatorName: '', contact: '' })
}

export function withdrawLocalLegalConsent(id: string)
{
  const receipt = listLocalLegalConsents().find(item => item.id === id)
  if (!receipt) throw new Error('未找到当前账户的授权记录。')
  return rememberLegalConsent({ ...receipt, withdrawnAt: receipt.withdrawnAt || new Date().toISOString() })
}

export function bindDemoLegalConsentBooking(id: string | undefined, bookingId: string)
{
  const receipt = assertActiveLegalConsent(id, 'BOOKING_SERVICE')
  if (receipt.recordMode !== 'device-demo' || receipt.subjectType !== 'demo-device') throw new Error('演示预约需要本机演示授权。')
  return rememberLegalConsent({ ...receipt, bookingId })
}

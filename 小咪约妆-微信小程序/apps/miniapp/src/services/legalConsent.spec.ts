import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_LEGAL_SERVICE_STATUS, getLegalDocument } from '@makeup-tool/validation'
import type { LegalConsentInput, LegalScene } from '@makeup-tool/contracts'
import { assertActiveLegalConsent, bindDemoLegalConsentBooking, configureLegalAccount, createDemoLegalConsent, listLocalLegalConsents, rememberLegalConsent, withdrawLocalLegalConsent } from './legalConsent'

let subject: { id: string; status: string } | null
const storage = new Map<string, unknown>()

function consentInput(scene: LegalScene = 'BOOKING_SERVICE'): LegalConsentInput
{
  const document = getLegalDocument(scene)
  return { scene, documentId: document.id, version: document.version, contentHash: document.contentHash, serviceContextHash: DEMO_LEGAL_SERVICE_STATUS.serviceContextHash, accepted: true, adultConfirmed: true, dataProcessingConfirmed: true, clientPlatform: 'wechat' }
}

beforeEach(() =>
{
  storage.clear()
  subject = { id: 'consumer-a', status: 'ACTIVE' }
  configureLegalAccount(() => subject)
  vi.stubGlobal('uni', { getStorageSync: (key: string) => storage.get(key), setStorageSync: (key: string, value: unknown) => storage.set(key, value) })
})
afterEach(() =>
{
  vi.unstubAllGlobals()
})

describe('独立同意的账户与用途边界', () =>
{
  it('三项缺一不可，旧版本或修改摘要无法签发', () =>
  {
    for (const key of ['accepted', 'adultConfirmed', 'dataProcessingConfirmed']) expect(() => createDemoLegalConsent({ ...consentInput(), [key]: false } as LegalConsentInput)).toThrow('分别确认')
    expect(() => createDemoLegalConsent({ ...consentInput(), contentHash: 'changed' })).toThrow('版本')
    expect(listLocalLegalConsents()).toEqual([])
  })
  it('本机演示明确标识且不签发远程AI同意', () =>
  {
    const receipt = createDemoLegalConsent(consentInput('FACE_LOCAL_ANALYSIS'))
    expect(receipt.recordMode).toBe('device-demo')
    expect(receipt.subjectType).toBe('demo-device')
    expect(() => createDemoLegalConsent(consentInput('STYLE_AI_SUMMARY'))).toThrow('本机演示')
    expect(() => assertActiveLegalConsent(receipt.id, 'BOOKING_SERVICE')).toThrow('单独同意')
  })
  it('换号及退出不能读取、使用、撤回另一账号记录', () =>
  {
    const receipt = createDemoLegalConsent(consentInput())
    subject = { id: 'consumer-b', status: 'ACTIVE' }
    expect(listLocalLegalConsents()).toEqual([])
    expect(() => assertActiveLegalConsent(receipt.id, 'BOOKING_SERVICE')).toThrow('单独同意')
    expect(() => withdrawLocalLegalConsent(receipt.id)).toThrow('当前账户')
    subject = null
    expect(() => listLocalLegalConsents()).toThrow('登录')
  })
  it('撤回后立即失效；预约凭证只能绑定一次且原记录保留', () =>
  {
    const first = createDemoLegalConsent(consentInput())
    bindDemoLegalConsentBooking(first.id, 'booking-a')
    expect(() => bindDemoLegalConsentBooking(first.id, 'booking-b')).toThrow('另一预约')
    expect(listLocalLegalConsents()[0]?.bookingId).toBe('booking-a')
    const second = createDemoLegalConsent(consentInput('FACE_LOCAL_ANALYSIS'))
    withdrawLocalLegalConsent(second.id)
    expect(() => assertActiveLegalConsent(second.id, 'FACE_LOCAL_ANALYSIS')).toThrow('单独同意')
    expect(listLocalLegalConsents().find(item => item.id === second.id)?.withdrawnAt).toBeTruthy()
  })
  it('正式服务器记录本机索引不会成为其他账号的授权', () =>
  {
    const receipt = createDemoLegalConsent(consentInput())
    expect(() => rememberLegalConsent({ ...receipt, subjectId: 'other-account', recordMode: 'server', subjectType: 'account' })).toThrow('账户已切换')
  })
})

import type { LegalConsentInput, LegalConsentReceipt, LegalScene, LegalServiceStatus } from '@makeup-tool/contracts'
import { getLegalDocument } from './legalDocuments.js'

const legalScenes: readonly LegalScene[] = ['FACE_LOCAL_ANALYSIS', 'STYLE_AI_SUMMARY', 'BOOKING_SERVICE']

function legalObject(value: unknown): Record<string, unknown>
{
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('授权参数格式不正确')
  return value as Record<string, unknown>
}

export function isLegalScene(value: unknown): value is LegalScene
{
  return typeof value === 'string' && legalScenes.includes(value as LegalScene)
}

export function normalizeLegalConsentInput(value: unknown): LegalConsentInput
{
  const input = legalObject(value)
  const allowed = ['scene', 'documentId', 'version', 'contentHash', 'serviceContextHash', 'accepted', 'adultConfirmed', 'dataProcessingConfirmed', 'clientPlatform']
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new Error('授权参数含有不允许的字段')
  if (!isLegalScene(input.scene)) throw new Error('授权场景不正确')
  if (input.adultConfirmed !== true) throw new Error('本服务仅向年满18周岁的成年人开放，请本人确认')
  if (input.accepted !== true) throw new Error('请先阅读并确认协议内容')
  if (input.dataProcessingConfirmed !== true) throw new Error('请单独确认本场景的数据处理授权')
  if (input.clientPlatform !== 'web' && input.clientPlatform !== 'wechat') throw new Error('授权平台不正确')
  if (typeof input.serviceContextHash !== 'string' || !/^[a-f0-9]{64}$/.test(input.serviceContextHash)) throw new Error('服务主体告知信息已变化，请重新核对')
  const document = getLegalDocument(input.scene)
  if (input.documentId !== document.id || input.version !== document.version || input.contentHash !== document.contentHash) throw new Error('协议内容已变化，请重新阅读并确认')
  return {
    scene: input.scene,
    documentId: document.id,
    version: document.version,
    contentHash: document.contentHash,
    serviceContextHash: input.serviceContextHash,
    accepted: true,
    adultConfirmed: true,
    dataProcessingConfirmed: true,
    clientPlatform: input.clientPlatform,
  }
}

export function getLegalServiceStatus(environment: Record<string, string | undefined>): LegalServiceStatus
{
  const operatorName = (environment.LEGAL_OPERATOR_NAME || '').trim()
  const contact = (environment.LEGAL_CONTACT || '').trim()
  const aiProviderName = (environment.LEGAL_AI_PROVIDER_NAME || '').trim()
  const aiProviderContact = (environment.LEGAL_AI_PROVIDER_CONTACT || '').trim()
  const aiDataRegion = environment.LEGAL_AI_DATA_REGION === 'CN' ? 'CN' : ''
  let matchingProvider = false
  try
  {
    const endpoint = new URL(environment.AI_API_BASE_URL || 'https://api.deepseek.com')
    matchingProvider = endpoint.protocol === 'https:' && endpoint.hostname === 'api.deepseek.com' && !endpoint.port && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash && ['', '/'].includes(endpoint.pathname) && aiProviderName === 'DeepSeek'
  }
  catch
  {
    matchingProvider = false
  }
  const ready = Boolean(operatorName && contact)
  const status: Omit<LegalServiceStatus, 'serviceContextHash'> = { ready, operatorName, contact, recordMode: 'server', aiReady: ready && Boolean(aiProviderContact) && aiDataRegion === 'CN' && matchingProvider, aiProviderName, aiProviderContact, aiDataRegion }
  return { ...status, serviceContextHash: hashLegalServiceContext(status) }
}

export function assertLegalServiceReady(status: LegalServiceStatus, scene: LegalScene): void
{
  if (!status.ready) throw new Error('运营主体与联系方式尚未补齐，正式服务暂未开放')
  if (scene === 'STYLE_AI_SUMMARY' && !status.aiReady) throw new Error('AI服务接收方与境内处理信息尚未确认，请使用本地建议')
}

export function assertLegalConsentReceipt(value: unknown, scene: LegalScene, subjectId: string): LegalConsentReceipt
{
  const receipt = legalObject(value)
  if (receipt.recordMode !== 'server' || receipt.subjectType !== 'account' || receipt.subjectId !== subjectId || receipt.scene !== scene) throw new Error('授权凭证不属于当前账户或场景，请重新确认')
  if (receipt.withdrawnAt) throw new Error('该授权已撤回，请重新阅读并确认')
  const input = normalizeLegalConsentInput({ scene: receipt.scene, documentId: receipt.documentId, version: receipt.version, contentHash: receipt.contentHash, serviceContextHash: receipt.serviceContextHash, accepted: receipt.accepted, adultConfirmed: receipt.adultConfirmed, dataProcessingConfirmed: receipt.dataProcessingConfirmed, clientPlatform: receipt.clientPlatform })
  if (typeof receipt.id !== 'string' || !receipt.id || typeof receipt.acceptedAt !== 'string' || !Number.isFinite(Date.parse(receipt.acceptedAt)) || typeof receipt.operatorName !== 'string' || !receipt.operatorName.trim() || typeof receipt.contact !== 'string' || !receipt.contact.trim()) throw new Error('授权凭证记录不完整，请重新确认')
  if (scene === 'STYLE_AI_SUMMARY' && (receipt.aiProviderName !== 'DeepSeek' || typeof receipt.aiProviderContact !== 'string' || !receipt.aiProviderContact.trim() || receipt.aiDataRegion !== 'CN')) throw new Error('AI接收方授权记录不完整，请重新确认')
  return { ...receipt, ...input } as unknown as LegalConsentReceipt
}

export function assertLegalConsentContext(receipt: LegalConsentReceipt, status: LegalServiceStatus): void
{
  if (receipt.serviceContextHash !== status.serviceContextHash) throw new Error('服务主体或数据接收方告知信息已变化，请重新阅读并确认')
  if (receipt.operatorName !== status.operatorName || receipt.contact !== status.contact) throw new Error('运营主体或联系方式已变化，请重新阅读并确认')
  if (receipt.scene === 'STYLE_AI_SUMMARY' && (receipt.aiProviderName !== status.aiProviderName || receipt.aiProviderContact !== status.aiProviderContact || receipt.aiDataRegion !== status.aiDataRegion)) throw new Error('AI接收方信息已变化，请重新阅读并确认')
}

const shaConstants = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]

function rotateRight(value: number, bits: number): number
{
  return (value >>> bits) | (value << (32 - bits))
}

function shaLegalText(value: string): string
{
  const bytes: number[] = []
  for (const character of value)
  {
    let point = character.codePointAt(0)!
    if (point >= 0xd800 && point <= 0xdfff) point = 0xfffd
    if (point < 0x80) bytes.push(point)
    else if (point < 0x800) bytes.push(0xc0 | (point >>> 6), 0x80 | (point & 0x3f))
    else if (point < 0x10000) bytes.push(0xe0 | (point >>> 12), 0x80 | ((point >>> 6) & 0x3f), 0x80 | (point & 0x3f))
    else bytes.push(0xf0 | (point >>> 18), 0x80 | ((point >>> 12) & 0x3f), 0x80 | ((point >>> 6) & 0x3f), 0x80 | (point & 0x3f))
  }
  const words = new Uint32Array(Math.ceil((bytes.length + 9) / 64) * 16)
  for (let index = 0; index < bytes.length; index++) words[index >>> 2] = words[index >>> 2]! | (bytes[index]! << (24 - (index % 4) * 8))
  words[bytes.length >>> 2] = words[bytes.length >>> 2]! | (0x80 << (24 - (bytes.length % 4) * 8))
  words[words.length - 2] = Math.floor(bytes.length * 8 / 0x100000000)
  words[words.length - 1] = (bytes.length * 8) >>> 0
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const schedule = new Uint32Array(64)
  for (let offset = 0; offset < words.length; offset += 16)
  {
    for (let index = 0; index < 16; index++) schedule[index] = words[offset + index]!
    for (let index = 16; index < 64; index++)
    {
      const first = schedule[index - 15]!
      const second = schedule[index - 2]!
      const sigma0 = rotateRight(first, 7) ^ rotateRight(first, 18) ^ (first >>> 3)
      const sigma1 = rotateRight(second, 17) ^ rotateRight(second, 19) ^ (second >>> 10)
      schedule[index] = (schedule[index - 16]! + sigma0 + schedule[index - 7]! + sigma1) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = hash as [number, number, number, number, number, number, number, number]
    for (let index = 0; index < 64; index++)
    {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const choice = (e & f) ^ (~e & g)
      const first = (h + sum1 + choice + shaConstants[index]! + schedule[index]!) >>> 0
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const second = (sum0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + first) >>> 0
      d = c
      c = b
      b = a
      a = (first + second) >>> 0
    }
    const round = [a, b, c, d, e, f, g, h]
    for (let index = 0; index < 8; index++) hash[index] = (hash[index]! + round[index]!) >>> 0
  }
  return hash.map(word => word.toString(16).padStart(8, '0')).join('')
}

export function hashLegalServiceContext(status: Pick<LegalServiceStatus, 'operatorName' | 'contact' | 'recordMode' | 'aiProviderName' | 'aiProviderContact' | 'aiDataRegion'>): string
{
  return shaLegalText(JSON.stringify({ operatorName: status.operatorName, contact: status.contact, recordMode: status.recordMode, aiProviderName: status.aiProviderName, aiProviderContact: status.aiProviderContact, aiDataRegion: status.aiDataRegion }))
}

const demoStatus: Omit<LegalServiceStatus, 'serviceContextHash'> = { ready: true, operatorName: '', contact: '', recordMode: 'device-demo', aiReady: false, aiProviderName: '', aiProviderContact: '', aiDataRegion: '' }
export const DEMO_LEGAL_SERVICE_STATUS: LegalServiceStatus = { ...demoStatus, serviceContextHash: hashLegalServiceContext(demoStatus) }

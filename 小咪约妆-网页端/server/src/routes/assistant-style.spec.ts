import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StyleAgentRequest } from '@makeup-tool/contracts'
import { UserModel } from '../models/User.js'
import { issueToken } from '../lib/tokens.js'
import { env } from '../config/env.js'
import { errorHandler, requestContext } from '../lib/http.js'
import assistantRoutes from './assistant.js'

const request: StyleAgentRequest = { features: { version: 1, source: 'manual', faceShape: 'round', confidence: 'low', eyeSpacing: 'unknown', eyeAspect: 'unknown', noseWidth: 'unknown', lipFullness: 'unknown' }, preference: '喜欢自然清透，不要太浓', useAi: false }
let server: Server, base: string
const savedProvider = { apiKey: env.DEEPSEEK_API_KEY, baseUrl: env.AI_API_BASE_URL }
const nativeFetch = fetch
const bearer = issueToken({ sub: '000000000000000000000001', kind: 'user', role: 'CONSUMER' })
beforeAll(async () => {
  const app = express(); app.use(requestContext, express.json()); app.use('/assistant', assistantRoutes); app.use(errorHandler)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/assistant`
})
beforeEach(() => { vi.spyOn(UserModel, 'findById').mockReturnValue({ select() { return this }, lean: async () => ({ role: 'CONSUMER', status: 'ACTIVE', phone: '13812345678', phoneVerifiedAt: new Date() }) } as never); env.DEEPSEEK_API_KEY = ''; env.AI_API_BASE_URL = 'https://api.deepseek.com' })
afterEach(() => { env.DEEPSEEK_API_KEY = savedProvider.apiKey; env.AI_API_BASE_URL = savedProvider.baseUrl; vi.unstubAllGlobals(); vi.restoreAllMocks() })
afterAll(async () => { if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })
async function post(payload: unknown, path = '/style') {
  const response = await nativeFetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` }, body: JSON.stringify(payload) })
  return { status: response.status, body: await response.json() as { success: boolean; data?: { source: string; notice: string }; error?: { code: string } } }
}

describe('REST assistant style endpoint', () => {
  it('已验证账户无密钥时仍可返回明确的本地建议且不访问模型', async () => {
    const transport = vi.fn(); vi.stubGlobal('fetch', transport)
    const result = await post(request)
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({ success: true, data: { source: 'rules', notice: expect.stringContaining('自主填写') } })
    expect(transport).not.toHaveBeenCalled()
  })
  it('入口拒绝图片、原始点位、超长偏好和缺少 AI 授权', async () => {
    const transport = vi.fn(); vi.stubGlobal('fetch', transport)
    for (const payload of [{ ...request, photo: 'data:image/jpeg;base64,abc' }, { ...request, features: { ...request.features, points: [[1, 2]] } }, { ...request, preference: '字'.repeat(501) }, { ...request, useAi: true }]) {
      const result = await post(payload)
      expect(result.status).toBe(400)
      expect(result.body).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } })
    }
    expect(transport).not.toHaveBeenCalled()
  })
  it('已有需求整理端点仍保留原有本地交互', async () => {
    const result = await post({ text: '大学城自然妆', config: { areas: [{ id: 'gdu-town', name: '广州大学城', shortName: '大学城', enabled: true }], styleTags: ['日常妆'], sceneTags: ['日常'] }, useAi: false }, '/parse')
    expect(result.status).toBe(200)
    expect(result.body.data?.source).toBe('rules')
  })
})

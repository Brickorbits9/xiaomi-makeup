import { describe, expect, it, vi } from 'vitest'
import { demoConfig } from '../../../apps/miniapp/src/data/seed'
import { assistantStatus, normalizeAssistantCatalog, parseDemandWithAssistant } from './assistant'

const provider = { baseUrl: 'https://api.deepseek.com', apiKey: 'test-secret', model: 'deepseek-flash' }
const text = '中大珠海毕业照，两个人，每人预算300元'
const response = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })

describe('DeepSeek需求整理接口', () => {
  it('未配置密钥时规则可用且不发送外部请求', async () => {
    const transport = vi.fn()
    expect(assistantStatus({ ...provider, apiKey: '' })).toEqual({ configured: false, mode: 'rules' })
    const result = await parseDemandWithAssistant(text, demoConfig, { ...provider, apiKey: '' }, transport)
    expect(result.source).toBe('rules')
    expect(transport).not.toHaveBeenCalled()
  })
  it('调用JSON模式，并在使用模型结果前限制字段和值', async () => {
    const transport = vi.fn(async () => response(JSON.stringify({ areaId: 'sysu-zhuhai', scene: '毕业照', people: 2, budgetPerPerson: 300, style: '虚构风格', date: '2026-02-31', notes: '模型改写', contacts: 'fake', score: 99 })))
    const result = await parseDemandWithAssistant(text, demoConfig, provider, transport)
    expect(result).toMatchObject({ source: 'ai', demand: { areaId: 'sysu-zhuhai', scene: '毕业照', people: 2, style: '', budgetPerPerson: 300, notes: text } })
    expect(result.demand).not.toHaveProperty('contacts')
    expect(result.demand).not.toHaveProperty('date')
    const call = transport.mock.calls[0] as unknown as [string, RequestInit]
    expect(call[0]).toBe('https://api.deepseek.com/chat/completions')
    const body = JSON.parse(String(call[1].body))
    expect(body).toMatchObject({ model: 'deepseek-flash', response_format: { type: 'json_object' }, thinking: { type: 'disabled' } })
    expect(body.messages[1].content).toBe(text)
    expect(JSON.stringify(body)).not.toContain('wechatId')
  })
  it('网络、错误状态、空内容、非法JSON均降级，不回显密钥或模型原文', async () => {
    const transports = [
      vi.fn(async () => { throw new Error('test-secret') }),
      vi.fn(async () => new Response('test-secret', { status: 429 })),
      vi.fn(async () => response('')),
      vi.fn(async () => response('not-json test-secret')),
      vi.fn(async () => response('[]')),
    ]
    for (const transport of transports) {
      const result = await parseDemandWithAssistant(text, demoConfig, provider, transport)
      expect(result.source).toBe('rules')
      expect(result.demand.areaId).toBe('sysu-zhuhai')
      expect(JSON.stringify(result)).not.toContain('test-secret')
    }
  })
  it('HTTP或包含认证信息的端点不发送密钥', async () => {
    for (const baseUrl of ['http://localhost:9000', 'https://user:pass@api.deepseek.com']) {
      const transport = vi.fn()
      expect((await parseDemandWithAssistant(text, demoConfig, { ...provider, baseUrl }, transport)).source).toBe('rules')
      expect(transport).not.toHaveBeenCalled()
    }
  })
  it('只把有界地区和标签作为助手上下文', () => {
    const config = normalizeAssistantCatalog({ ...demoConfig, contacts: 'private', styleTags: ['日常妆', '日常妆', 123] })
    expect(config.styleTags).toEqual(['日常妆'])
    expect(config).not.toHaveProperty('contacts')
    expect(() => normalizeAssistantCatalog({ areas: [] })).toThrow('没有可用')
  })
})

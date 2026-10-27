import { describe, expect, it, vi } from 'vitest'
import type { FaceFeatureSummary, StyleAgentRequest } from '@makeup-tool/contracts'
import { buildStylePlanLocally, generateStylePlanWithAssistant, normalizeFaceFeatureSummary, normalizeStyleAgentRequest, normalizeStyleAgentResult, normalizeStylePlanResult, STYLE_CATALOG } from './style-agent'

const features: FaceFeatureSummary = { version: 1, source: 'wechat-vk', faceShape: 'round', confidence: 'medium', eyeSpacing: 'balanced', eyeAspect: 'round', noseWidth: 'balanced', lipFullness: 'balanced' }
const request: StyleAgentRequest = { features, preference: '希望自然清透，日常上课，不要太浓', scene: '日常', skinSelfReport: 'dry', useAi: false }
const provider = { baseUrl: 'https://api.deepseek.com', apiKey: 'test-secret', model: 'deepseek-flash' }
const aiRequest: StyleAgentRequest = { ...request, useAi: true, consentVersion: 'style-summary-v1', consentReceiptId: 'test-consent-receipt' }
const validResult = { interpretation: '喜欢自然轻薄的日常妆感。', recommendations: [
  { styleId: 'natural', reason: '清透底妆呼应自然日常的偏好。', tips: ['底妆薄涂，腮红向外轻轻晕开。'] },
  { styleId: 'rose', reason: '柔雾色彩可以提供轻柔的变化。', tips: ['唇颊选择相近色调。'] },
  { styleId: 'photogenic', reason: '在拍照时保留自然层次。', tips: ['自然光下确认底妆色号。'] },
] }
const response = (content: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }), { status: 200 })

describe('妆造 agent 边界与本地规则', () => {
  it('只接受有界、可编辑的枚举摘要，拒绝照片、点位及未约定字段', () => {
    expect(normalizeFaceFeatureSummary(features)).toEqual(features)
    for (const extra of [{ photo: 'data:image/jpeg;base64,abc' }, { landmarks: [[0.1, 0.2]] }, { imageUrl: 'https://example.test/face.jpg' }, { age: 20 }, { faceId: 'identity' }]) {
      expect(() => normalizeStyleAgentRequest({ ...request, ...extra })).toThrow('不能上传')
      expect(() => normalizeStyleAgentRequest({ ...request, features: { ...features, ...extra } })).toThrow('不能上传')
    }
    expect(() => normalizeFaceFeatureSummary({ ...features, faceShape: 'data:image/jpeg;base64,abc' })).toThrow('选项')
    expect(() => normalizeFaceFeatureSummary({ ...features, version: 2 })).toThrow('版本')
    expect(() => normalizeFaceFeatureSummary({ ...features, eyeAspect: undefined })).toThrow('选项')
  })

  it('校验偏好、场景、肤质自述和外发授权，不默许 AI 调用', () => {
    for (const preference of ['', ' '.repeat(4), '妆'.repeat(501), '看看 https://example.test/face.jpg', 'data:image/jpeg;base64,abc']) expect(() => normalizeStyleAgentRequest({ ...request, preference })).toThrow()
    expect(normalizeStyleAgentRequest({ ...request, preference: '妆'.repeat(500) }).preference).toHaveLength(500)
    expect(() => normalizeStyleAgentRequest({ ...request, scene: '场'.repeat(31) })).toThrow('场景')
    expect(() => normalizeStyleAgentRequest({ ...request, skinSelfReport: 'detected-oily' })).toThrow('自述')
    expect(() => normalizeStyleAgentRequest({ ...request, useAi: 'true' })).toThrow('请选择')
    expect(() => normalizeStyleAgentRequest({ ...request, useAi: true })).toThrow('授权')
    expect(() => normalizeStyleAgentRequest({ ...request, useAi: true, consentVersion: 'old' })).toThrow('授权')
    expect(normalizeStyleAgentRequest(aiRequest)).toEqual(aiRequest)
  })

  it('自主填写有独立来源标注，不能伪装为视觉识别或统计置信度', () => {
    expect(() => normalizeFaceFeatureSummary({ ...features, source: 'manual' })).toThrow('自主填写')
    const manual = buildStylePlanLocally({ ...request, features: { ...features, source: 'manual', confidence: 'low' } })
    expect(manual.source).toBe('rules')
    expect(manual.notice).toContain('未进行视觉识别')
    expect(manual.notice).not.toContain('%')
  })

  it('用户偏好优先于脸型，否定约束不会变成正向推荐', () => {
    const natural = buildStylePlanLocally(request)
    expect(natural.recommendations[0]?.styleId).toBe('natural')
    expect(natural.recommendations.map((item) => item.styleId)).not.toContain('stage')
    expect(natural.recommendations.map((item) => item.styleId)).not.toContain('defined')
    expect(natural.recommendations.map((item) => item.styleId)).not.toContain('vintage')
    const vintage = buildStylePlanLocally({ ...request, preference: '喜欢复古港风红唇，避免粉色，不想日常妆', scene: '约会' })
    expect(vintage.recommendations[0]?.styleId).toBe('vintage')
    expect(vintage.recommendations.map((item) => item.styleId)).not.toContain('rose')
    expect(vintage.recommendations.map((item) => item.styleId)).not.toContain('natural')
    const notPink = buildStylePlanLocally({ ...request, preference: '不喜欢粉色，但是喜欢自然清透' })
    expect(notPink.recommendations[0]?.styleId).toBe('natural')
    expect(notPink.recommendations.map((item) => item.styleId)).not.toContain('rose')
    for (const preference of ['不想要粉色，喜欢自然', '不太喜欢温柔玫瑰，想要自然', '不要粉色但想要自然']) {
      const result = buildStylePlanLocally({ ...request, preference })
      expect(result.recommendations[0]?.styleId).toBe('natural')
      expect(result.recommendations.map((item) => item.styleId)).not.toContain('rose')
    }
    expect(buildStylePlanLocally({ ...request, preference: '不希望太浓，喜欢自然' }).recommendations.map((item) => item.styleId)).not.toContain('stage')
  })

  it('不以结果数量覆盖明确排除，全部排除时请用户补充偏好', () => {
    const result = buildStylePlanLocally({ ...request, preference: '不要日常妆；不要约会妆；不要写真妆；不要新娘妆；不要舞台妆' })
    expect(result.recommendations).toEqual([])
    expect(result.interpretation).toContain('补充')
  })

  it('肤质只使用自述，unknown 特征不冒充检测结论', () => {
    const unknown = { ...features, faceShape: 'unknown', eyeSpacing: 'unknown', eyeAspect: 'unknown', noseWidth: 'unknown', lipFullness: 'unknown' } as FaceFeatureSummary
    const result = buildStylePlanLocally({ ...request, features: unknown })
    expect(result.featureNotes).toEqual(['轮廓暂不确定，可按喜好选择妆面'])
    expect(result.recommendations[0]?.tips.join('')).toContain('按你自述')
    expect(result.notice).toContain('自拍不能确定肤质')
  })

  it('AI 不可用或未授权时只用本地规则，不发外部请求', async () => {
    const transport = vi.fn()
    expect((await generateStylePlanWithAssistant(request, provider, transport)).source).toBe('rules')
    expect((await generateStylePlanWithAssistant(aiRequest, { ...provider, apiKey: '' }, transport)).source).toBe('rules')
    expect(transport).not.toHaveBeenCalled()
  })

  it('只发送摘要和偏好，模型不能设置标题、搜索标签、目录外风格或面部结论', async () => {
    const transport = vi.fn(async () => response(validResult))
    const result = await generateStylePlanWithAssistant(aiRequest, provider, transport)
    expect(result.source).toBe('ai')
    expect(result.recommendations[0]).toMatchObject({ styleId: 'natural', title: '清透日常', catalogStyle: '日常妆', keywords: ['日常妆', '自然', '清透'] })
    expect(result.featureNotes).toEqual(buildStylePlanLocally(request).featureNotes)
    const call = transport.mock.calls[0] as unknown as [string, RequestInit]
    expect(call[0]).toBe('https://api.deepseek.com/chat/completions')
    const body = JSON.parse(String(call[1].body))
    expect(body).toMatchObject({ response_format: { type: 'json_object' }, thinking: { type: 'disabled' } })
    expect(JSON.parse(body.messages[1].content)).toEqual({ features, preference: request.preference, scene: request.scene, skinSelfReport: request.skinSelfReport })
    for (const key of ['imageUrl', 'landmarks', 'photo', 'image_url', 'base64', 'wechatId', 'phone', 'useAi', 'consentVersion']) expect(JSON.parse(body.messages[1].content)).not.toHaveProperty(key)
  })

  it('模型输出逐项验证，拒绝未知字段、重复、图片、偏好冲突和敏感推断', () => {
    const replacements: unknown[] = [
      { ...validResult, featureNotes: ['你是圆脸'] },
      { ...validResult, recommendations: [validResult.recommendations[0]] },
      { ...validResult, recommendations: Array(3).fill(validResult.recommendations[0]) },
      { ...validResult, recommendations: [{ ...validResult.recommendations[0], styleId: 'invented' }, ...validResult.recommendations.slice(1)] },
      { ...validResult, recommendations: [{ ...validResult.recommendations[0], imageUrl: 'https://example.test/image.jpg' }, ...validResult.recommendations.slice(1)] },
      { ...validResult, recommendations: [{ ...validResult.recommendations[0], styleId: 'stage' }, ...validResult.recommendations.slice(1)] },
    ]
    for (const raw of replacements) expect(() => normalizeStyleAgentResult(raw, aiRequest)).toThrow()
    for (const unsafe of ['颜值打分90', '年龄18岁', '种族分析', '皮炎诊断', '你有焦虑情绪', '你的缺点需要矫正', '你是废物', '滚开蠢货', '你是傻逼脑残', '去死', 'https://example.test/', '<script>alert(1)</script>', '保证100%有效', '微信号makeup']) {
      expect(() => normalizeStyleAgentResult({ ...validResult, interpretation: unsafe }, aiRequest)).toThrow()
      expect(() => normalizeStyleAgentResult({ ...validResult, recommendations: [{ ...validResult.recommendations[0], tips: [unsafe] }, ...validResult.recommendations.slice(1)] }, aiRequest)).toThrow()
    }
    expect(() => normalizeStyleAgentResult({ ...validResult, interpretation: '字'.repeat(101) }, aiRequest)).toThrow()
  })

  it('超时、网络失败、非 JSON 和无效输出均明确回退且不泄露模型原文和密钥', async () => {
    const transports = [
      vi.fn(async () => { throw new Error('test-secret') }),
      vi.fn(async () => new Response('test-secret', { status: 429 })),
      vi.fn(async () => response('test-secret')),
      vi.fn(async () => response([])),
      vi.fn(async () => response({ ...validResult, interpretation: '年龄18岁' })),
      vi.fn(async () => response('字'.repeat(12001))),
    ]
    for (const transport of transports) {
      const result = await generateStylePlanWithAssistant(aiRequest, provider, transport)
      expect(result.source).toBe('rules')
      expect(result.notice).toContain('AI 暂不可用')
      expect(JSON.stringify(result)).not.toContain('test-secret')
    }
  })

  it('不向非 HTTPS 或带认证信息的配置发送密钥', async () => {
    for (const baseUrl of ['http://localhost:9000', 'https://user:pass@api.deepseek.com', 'https://api.deepseek.com?leak=1', 'https://api.deepseek.com#fragment']) {
      const transport = vi.fn()
      expect((await generateStylePlanWithAssistant(aiRequest, { ...provider, baseUrl }, transport)).source).toBe('rules')
      expect(transport).not.toHaveBeenCalled()
    }
  })

  it('目录有现有发现筛选标签，结果关键词不包含外链或任意模型字段', () => {
    const currentTags = ['日常妆', '约会妆', '新娘妆', '舞台妆', '写真妆', '角色妆']
    expect(new Set(STYLE_CATALOG.map((item) => item.id)).size).toBe(STYLE_CATALOG.length)
    for (const item of STYLE_CATALOG) expect(currentTags).toContain(item.catalogStyle)
  })

  it('客户端再次验证来源和 AI 字段，重建目录名称、特征说明和通知，不信任服务返回的装饰文案', () => {
    const trusted = normalizeStyleAgentResult(validResult, aiRequest)
    const result = normalizeStylePlanResult({ ...trusted, featureNotes: ['颜值100'], notice: 'https://evil.test/', recommendations: trusted.recommendations.map((item) => ({ ...item, title: '<script>malicious</script>', keywords: ['phone:123'], catalogStyle: '虚构风格' })) }, aiRequest)
    expect(result).toEqual(trusted)
    expect(() => normalizeStylePlanResult(trusted, request)).toThrow('来源')
    expect(() => normalizeStylePlanResult({ ...trusted, image: 'data:image/jpeg;base64,abc' }, aiRequest)).toThrow('格式')
    expect(() => normalizeStylePlanResult({ ...trusted, recommendations: trusted.recommendations.map((item) => ({ ...item, reason: '<script>malicious</script>' })) }, aiRequest)).toThrow()
    const local = normalizeStylePlanResult({ source: 'rules', recommendations: [{ styleId: 'bad' }], interpretation: '年龄18岁' }, aiRequest)
    expect(local.source).toBe('rules')
    expect(local.recommendations).toEqual(buildStylePlanLocally(request).recommendations)
    expect(local.notice).toContain('AI 没有参与')
  })
})

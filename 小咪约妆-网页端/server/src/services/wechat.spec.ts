import { afterEach, describe, expect, it, vi } from 'vitest'
import { env } from '../config/env.js'
import { exchangeWechatPhoneCode, reminderTemplateFields } from './wechat.js'

const original = { WECHAT_APP_ID: env.WECHAT_APP_ID, WECHAT_APP_SECRET: env.WECHAT_APP_SECRET, WECHAT_SUBSCRIBE_TEMPLATE_ID: env.WECHAT_SUBSCRIBE_TEMPLATE_ID, WECHAT_SUBSCRIBE_TEMPLATE_FIELDS: env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS }
afterEach(() => { Object.assign(env, original); vi.restoreAllMocks() })
describe('Verified WeChat phone exchange', () => {
  it('trusts the server exchange and validates the app watermark before accepting a phone number', async () => {
    Object.assign(env, { WECHAT_APP_ID: 'test-app', WECHAT_APP_SECRET: 'test-secret' })
    const mocked = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'fake-access-token', expires_in: 7200 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 0, phone_info: { purePhoneNumber: '13812345678', watermark: { appid: 'other-app' } } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 0, phone_info: { purePhoneNumber: '13812345678', countryCode: '1', watermark: { appid: 'test-app' } } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 0, phone_info: { purePhoneNumber: '13812345678', watermark: { appid: 'test-app' } } })))
    await expect(exchangeWechatPhoneCode('bad-code')).rejects.toMatchObject({ code: 'PHONE_BINDING_FAILED' })
    await expect(exchangeWechatPhoneCode('foreign-country-code')).rejects.toMatchObject({ code: 'PHONE_BINDING_FAILED' })
    await expect(exchangeWechatPhoneCode('good-code')).resolves.toBe('13812345678')
    expect(JSON.parse(String(mocked.mock.calls[1]?.[1]?.body))).toEqual({ code: 'bad-code' })
    expect(mocked.mock.calls[0]?.[0]).toBe('https://api.weixin.qq.com/cgi-bin/stable_token')
  })
  it('keeps reminders unavailable until the actual template key mapping is configured', () => {
    Object.assign(env, { WECHAT_SUBSCRIBE_TEMPLATE_ID: 'template', WECHAT_SUBSCRIBE_TEMPLATE_FIELDS: '{"thing1":"title","time2":"time"}' })
    expect(reminderTemplateFields()).toEqual({ thing1: 'title', time2: 'time' })
    env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS = '{"time2":"location"}'
    expect(reminderTemplateFields()).toBeNull()
    env.WECHAT_SUBSCRIBE_TEMPLATE_FIELDS = '{"thing1":"phone"}'
    expect(reminderTemplateFields()).toBeNull()
  })
})

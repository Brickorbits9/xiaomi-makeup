declare module 'wx-server-sdk' {
  const cloud: {
    DYNAMIC_CURRENT_ENV: string
    init(options: { env: string }): void
    database(): unknown
    getWXContext(): unknown
    openapi: {
      phonenumber: { getPhoneNumber(input: { code: string }): Promise<{ errCode?: number; errcode?: number; phoneInfo?: { phoneNumber?: string; purePhoneNumber?: string; countryCode?: string; watermark?: { appid?: string } }; phone_info?: { phoneNumber?: string; purePhoneNumber?: string; countryCode?: string; watermark?: { appid?: string } } }> }
      subscribeMessage: { send(input: { touser: string; templateId: string; page: string; miniprogramState: 'formal' | 'trial' | 'developer'; lang: string; data: Record<string, { value: string }> }): Promise<{ errCode?: number; errcode?: number }> }
    }
  }
  export default cloud
}

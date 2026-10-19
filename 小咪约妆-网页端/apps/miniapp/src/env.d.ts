/// <reference types="@dcloudio/types" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_MODE?: 'demo' | 'cloud' | 'api'
  readonly VITE_CLOUDBASE_ENV_ID?: string
  readonly VITE_CLOUDBASE_REGION?: string
  readonly VITE_CLOUDBASE_PUBLISHABLE_KEY?: string
  readonly VITE_API_BASE_URL?: string
  readonly VITE_ASSISTANT_API_BASE_URL?: string
  readonly VITE_ENABLE_ADMIN_DEMO?: 'true' | 'false'
  readonly VITE_WEB_PHONE_LOGIN_ENABLED?: 'true' | 'false'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const wx: {
  requestSubscribeMessage(options: { tmplIds: string[]; success: (result: Record<string, string>) => void; fail: (error: unknown) => void }): void
  cloud: {
    init(options: { env: string; traceUser?: boolean }): void
    callFunction(options: { name: string; data: Record<string, unknown> }): Promise<{ result?: unknown }>
    uploadFile(options: { cloudPath: string; filePath: string }): Promise<{ fileID: string }>
    getTempFileURL(options: { fileList: string[] }): Promise<{ fileList: Array<{ fileID: string; tempFileURL?: string; status: number }> }>
  }
  setClipboardData(options: { data: string; success?: () => void; fail?: (error: unknown) => void }): void
  showToast(options: { title: string; icon?: 'success' | 'none' }): void
  makePhoneCall(options: { phoneNumber: string; success?: () => void; fail?: (error: unknown) => void }): void
}

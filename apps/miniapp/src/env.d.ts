/// <reference types="@dcloudio/types" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_MODE?: 'demo' | 'cloud' | 'api'
  readonly VITE_CLOUDBASE_ENV_ID?: string
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const wx: {
  cloud: {
    init(options: { env: string; traceUser?: boolean }): void
    callFunction(options: { name: string; data: Record<string, unknown> }): Promise<{ result?: unknown }>
  }
}

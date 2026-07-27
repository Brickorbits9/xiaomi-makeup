declare module 'wx-server-sdk' {
  const cloud: {
    DYNAMIC_CURRENT_ENV: string
    init(options: { env: string }): void
    database(): unknown
    getWXContext(): unknown
  }
  export default cloud
}

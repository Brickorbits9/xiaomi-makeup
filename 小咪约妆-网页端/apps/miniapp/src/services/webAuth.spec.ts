import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountStatus, ErrorCode, UserRole } from '@makeup-tool/contracts'

const sdk = vi.hoisted(() => {
  const storage = new Map<string, unknown>()
  const state = { session: null as unknown, sendError: false, rebindError: false }
  const user = { id: 'verified-business-id', role: 'CONSUMER', status: 'ACTIVE', phoneBound: true, wechatBound: false, createdAt: '2026-10-13T00:00:00Z' }
  const verify = vi.fn(async ({ token }: { token: string }) => {
    if (token !== '123456') return { error: { message: '验证码不正确' } }
    state.session = { sub: 'platform-uid' }
    return { data: { session: state.session }, error: null }
  })
  const verifyChange = vi.fn(async ({ phone, token }: { phone: string; token: string }) => token === '123456' && phone === '+8613800000008' ? { data: { user: { id: 'platform-uid' } }, error: null } : { error: { message: '验证码不正确' } })
  const app = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: state.session }, error: null })),
      signInAnonymously: vi.fn(async () => { state.session = { sub: 'anonymous-uid' }; return { data: { session: state.session }, error: null } }),
      signOut: vi.fn(async () => { state.session = null; return undefined }),
      signInWithOtp: vi.fn(async () => state.sendError ? { data: {}, error: { message: '短信未开通' } } : { data: { verifyOtp: verify }, error: null }),
      updateUser: vi.fn(async () => ({ data: { verifyOtp: verifyChange }, error: null })),
    },
    callFunction: vi.fn(async (input: { name: string; data: { action: string; payload: unknown }; parse: boolean }) => {
      if (input.data.action === 'prepareWebPhoneChange') return { result: { ok: true as const, data: { challenge: 'a'.repeat(64), expiresAt: new Date(Date.now() + 600_000).toISOString() }, requestId: 'prepare' } }
      if (input.data.action === 'rebindWebPhone') return state.rebindError ? { result: { ok: false as const, error: { code: ErrorCode.NETWORK_ERROR, message: '临时保存失败' }, requestId: 'retry' } } : { result: { ok: true as const, data: { ...user, phoneMasked: '138****0008' }, requestId: 'rebind' } }
      const email = (input.data.payload as { method?: string }).method === 'email'
      return { result: { ok: true as const, data: { token: 'cloud-session', user: email ? { ...user, phoneBound: false, emailBound: true, emailMasked: 'te***@example.com' } : user }, requestId: 'verified-request' } }
    }),
  }
  return { storage, state, app, verify, verifyChange, user, init: vi.fn(() => app) }
})
vi.mock('@cloudbase/js-sdk', () => ({ default: { init: sdk.init } }))

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); sdk.storage.clear(); sdk.state.session = null; sdk.state.sendError = false; sdk.state.rebindError = false
  vi.stubGlobal('window', {}); vi.stubGlobal('document', {})
  vi.stubGlobal('uni', { getStorageSync: (key: string) => sdk.storage.get(key), setStorageSync: (key: string, value: unknown) => sdk.storage.set(key, value), removeStorageSync: (key: string) => sdk.storage.delete(key) })
  vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'configured-test-env')
  vi.stubEnv('VITE_CLOUDBASE_REGION', 'ap-shanghai')
  vi.stubEnv('VITE_CLOUDBASE_PUBLISHABLE_KEY', '')
  vi.stubEnv('VITE_WEB_PHONE_LOGIN_ENABLED', 'true')
})

describe('browser SMS SDK authentication', () => {
  it('fails clearly when cloud environment is missing without reporting a successful send', async () => {
    vi.stubEnv('VITE_CLOUDBASE_ENV_ID', '')
    const auth = await import('./webAuth')
    await expect(auth.sendWebLoginCode('13800000009')).rejects.toThrow('云环境 ID')
    expect(sdk.app.auth.signInWithOtp).not.toHaveBeenCalled()
    expect(auth.hasWebSession()).toBe(false)
  })
  it('does not establish an application session for anonymous public browsing', async () => {
    const auth = await import('./webAuth')
    await auth.callWebCloud('public', 'getCatalog', {})
    expect(sdk.app.auth.signInAnonymously).toHaveBeenCalledOnce()
    expect(auth.hasWebSession()).toBe(false)
    expect(sdk.app.callFunction).toHaveBeenCalledWith({ name: 'public', data: { action: 'getCatalog', payload: {} }, parse: true })
  })
  it('only maps business identity after successful verification and never sends an asserted UID', async () => {
    const auth = await import('./webAuth')
    expect(await auth.sendWebLoginCode('13800000009')).toEqual({ cooldownSeconds: 60 })
    expect(auth.hasWebSession()).toBe(false)
    await expect(auth.loginWebPhone('13800000009', '999999', UserRole.CONSUMER)).rejects.toThrow('验证码不正确')
    expect(sdk.app.callFunction).not.toHaveBeenCalled()
    const result = await auth.loginWebPhone('13800000009', '123456', UserRole.CONSUMER)
    expect(result.user).toMatchObject({ id: 'verified-business-id', status: AccountStatus.ACTIVE })
    expect(sdk.app.callFunction).toHaveBeenCalledWith({ name: 'auth', data: { action: 'webLogin', payload: { phone: '13800000009', role: UserRole.CONSUMER } }, parse: true })
    expect(auth.hasWebSession()).toBe(true)
    await auth.logoutWeb()
    expect(auth.hasWebSession()).toBe(false)
    expect(sdk.state.session).toBe(null)
  })
  it('keeps failed sends and phone mismatches unregistered and bounds resend frequency', async () => {
    const auth = await import('./webAuth')
    sdk.state.sendError = true
    await expect(auth.sendWebLoginCode('13800000009')).rejects.toThrow('短信未开通')
    sdk.state.sendError = false
    await auth.sendWebLoginCode('13800000009')
    await expect(auth.sendWebLoginCode('13800000009')).rejects.toThrow('秒后')
    await expect(auth.loginWebPhone('13800000008', '123456', UserRole.CONSUMER)).rejects.toThrow('当前手机号')
    expect(auth.hasWebSession()).toBe(false)
  })
  it('does not restore a signed-in marker when the cloud login finishes after cancellation', async () => {
    const auth = await import('./webAuth')
    await auth.sendWebLoginCode('13800000009')
    let complete!: (value: Awaited<ReturnType<typeof sdk.app.callFunction>>) => void
    sdk.app.callFunction.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
    const pending = auth.loginWebPhone('13800000009', '123456', UserRole.CONSUMER)
    await vi.waitFor(() => expect(sdk.app.callFunction).toHaveBeenCalledOnce())
    auth.cancelWebLoginAttempt()
    complete({ result: { ok: true, data: { token: 'cloud-session', user: sdk.user }, requestId: 'late' } })
    await expect(pending).rejects.toThrow('已取消')
    expect(auth.hasWebSession()).toBe(false)
  })
  it('verifies the original account then changes phone on the same UID without signing out or registering a new account', async () => {
    sdk.state.session = { sub: 'platform-uid' }
    const auth = await import('./webAuth')
    auth.establishWebSession()
    await auth.sendWebPhoneChangeCode('13800000008')
    expect(sdk.app.auth.signOut).not.toHaveBeenCalled()
    expect(sdk.app.auth.signInWithOtp).not.toHaveBeenCalled()
    expect(sdk.app.callFunction.mock.invocationCallOrder[0]!).toBeLessThan(sdk.app.auth.updateUser.mock.invocationCallOrder[0]!)
    expect(sdk.app.auth.updateUser).toHaveBeenCalledWith({ phone: '+8613800000008' })
    const updated = await auth.confirmWebPhoneChange('13800000008', '123456')
    expect(updated).toMatchObject({ id: sdk.user.id, phoneMasked: '138****0008' })
    expect(sdk.state.session).toEqual({ sub: 'platform-uid' })
    expect(auth.hasWebSession()).toBe(true)
    expect(sdk.app.callFunction).toHaveBeenLastCalledWith({ name: 'auth', data: { action: 'rebindWebPhone', payload: { phone: '13800000008', challenge: 'a'.repeat(64) } }, parse: true })
  })
  it('does not save a new phone for a failed OTP or a different entered phone', async () => {
    sdk.state.session = { sub: 'platform-uid' }
    const auth = await import('./webAuth')
    await auth.sendWebPhoneChangeCode('13800000008')
    await expect(auth.confirmWebPhoneChange('13800000009', '123456')).rejects.toThrow('过期')
    await expect(auth.confirmWebPhoneChange('13800000008', '999999')).rejects.toThrow('验证码不正确')
    expect(sdk.app.callFunction).toHaveBeenCalledOnce()
  })
  it('retries a failed database save without trying to consume the successful OTP twice', async () => {
    sdk.state.session = { sub: 'platform-uid' }
    const auth = await import('./webAuth')
    await auth.sendWebPhoneChangeCode('13800000008')
    sdk.state.rebindError = true
    await expect(auth.confirmWebPhoneChange('13800000008', '123456')).rejects.toThrow('临时保存失败')
    sdk.state.rebindError = false
    expect(await auth.confirmWebPhoneChange('13800000008', '123456')).toMatchObject({ id: sdk.user.id })
    expect(sdk.verifyChange).toHaveBeenCalledOnce()
  })
  it('keeps a late phone-change response from restoring an account after logout', async () => {
    sdk.state.session = { sub: 'platform-uid' }
    const auth = await import('./webAuth')
    auth.establishWebSession()
    await auth.sendWebPhoneChangeCode('13800000008')
    let complete!: (value: Awaited<ReturnType<typeof sdk.app.callFunction>>) => void
    sdk.app.callFunction.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
    const pending = auth.confirmWebPhoneChange('13800000008', '123456')
    await vi.waitFor(() => expect(sdk.app.callFunction).toHaveBeenCalledTimes(2))
    await auth.logoutWeb()
    complete({ result: { ok: true, data: { ...sdk.user, phoneMasked: '138****0008' }, requestId: 'late-rebind' } })
    await expect(pending).rejects.toThrow('已取消')
    expect(auth.hasWebSession()).toBe(false)
  })
})


describe('browser email verification', () => {
  it('uses the official email OTP and maps only the server-verified identity without a claimed UID', async () => {
    const auth = await import('./webAuth')
    await auth.sendWebEmailLoginCode(' Test@Example.com ')
    expect(sdk.app.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'test@example.com', options: { shouldCreateUser: true } })
    expect(auth.hasWebSession()).toBe(false)
    await expect(auth.loginWebEmail('test@example.com', '999999', UserRole.CONSUMER)).rejects.toThrow('验证码不正确')
    expect(sdk.app.callFunction).not.toHaveBeenCalled()
    const result = await auth.loginWebEmail('test@example.com', '123456', UserRole.CONSUMER)
    expect(result.user).toMatchObject({ emailBound: true, phoneBound: false })
    expect(sdk.app.callFunction).toHaveBeenCalledWith({ name: 'auth', data: { action: 'webLogin', payload: { method: 'email', email: 'test@example.com', role: UserRole.CONSUMER } }, parse: true })
    expect(auth.hasWebSession()).toBe(true)
  })
  it('keeps pending SMS clearly disabled while email login can proceed', async () => {
    vi.stubEnv('VITE_WEB_PHONE_LOGIN_ENABLED', 'false')
    const auth = await import('./webAuth')
    await expect(auth.sendWebLoginCode('13800000009')).rejects.toThrow('暂未开通')
    expect(sdk.app.auth.signInWithOtp).not.toHaveBeenCalled()
    await auth.sendWebEmailLoginCode('test@example.com')
    const result = await auth.loginWebEmail('test@example.com', '123456', UserRole.PUBLISHER)
    expect(result.user.emailBound).toBe(true)
    await auth.logoutWeb(); expect(auth.hasWebSession()).toBe(false)
  })
  it('does not accept an invalid email, a different recipient or a phone challenge as an email OTP', async () => {
    const auth = await import('./webAuth')
    await expect(auth.sendWebEmailLoginCode('bad@@example.com')).rejects.toThrow('有效的邮箱')
    expect(sdk.app.auth.signInWithOtp).not.toHaveBeenCalled()
    await auth.sendWebEmailLoginCode('test@example.com')
    await expect(auth.loginWebEmail('other@example.com', '123456', UserRole.CONSUMER)).rejects.toThrow('当前邮箱')
    await expect(auth.loginWebPhone('13800000009', '123456', UserRole.CONSUMER)).rejects.toThrow('当前手机号')
    await expect(auth.sendWebEmailLoginCode('test@example.com')).rejects.toThrow('秒后')
    expect(auth.hasWebSession()).toBe(false)
  })
  it('does not fabricate send success without configuration and allows a failed send to be retried', async () => {
    vi.stubEnv('VITE_CLOUDBASE_ENV_ID', '')
    const auth = await import('./webAuth')
    await expect(auth.sendWebEmailLoginCode('test@example.com')).rejects.toThrow('云环境 ID')
    expect(auth.hasWebSession()).toBe(false)
    vi.stubEnv('VITE_CLOUDBASE_ENV_ID', 'configured-test-env')
    sdk.state.sendError = true
    await expect(auth.sendWebEmailLoginCode('test@example.com')).rejects.toThrow()
    sdk.state.sendError = false
    expect(await auth.sendWebEmailLoginCode('test@example.com')).toEqual({ cooldownSeconds: 60 })
  })
  it('does not restore application login after a late email mapping response and cancellation', async () => {
    const auth = await import('./webAuth'); await auth.sendWebEmailLoginCode('test@example.com')
    let complete!: (value: Awaited<ReturnType<typeof sdk.app.callFunction>>) => void
    sdk.app.callFunction.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
    const pending = auth.loginWebEmail('test@example.com', '123456', UserRole.CONSUMER)
    await vi.waitFor(() => expect(sdk.app.callFunction).toHaveBeenCalledOnce())
    auth.cancelWebLoginAttempt()
    complete({ result: { ok: true, data: { token: 'cloud-session', user: sdk.user }, requestId: 'late-email' } })
    await expect(pending).rejects.toThrow('已取消'); expect(auth.hasWebSession()).toBe(false)
  })
  it('retries business-account mapping without consuming a successful OTP twice', async () => {
    const auth = await import('./webAuth'); await auth.sendWebEmailLoginCode('test@example.com')
    sdk.app.callFunction.mockResolvedValueOnce({ result: { ok: false, error: { code: ErrorCode.NETWORK_ERROR, message: '账户映射暂时失败' }, requestId: 'retry-email' } })
    await expect(auth.loginWebEmail('test@example.com', '123456', UserRole.CONSUMER)).rejects.toThrow('暂时失败')
    expect(auth.hasWebSession()).toBe(false)
    expect((await auth.loginWebEmail('test@example.com', '123456', UserRole.CONSUMER)).user.emailBound).toBe(true)
    expect(sdk.verify).toHaveBeenCalledOnce()
  })
})

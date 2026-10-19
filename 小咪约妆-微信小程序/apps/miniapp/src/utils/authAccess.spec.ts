import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const navigateTo = vi.fn(), redirectTo = vi.fn(), switchTab = vi.fn(), showModal = vi.fn(), addInterceptor = vi.fn()
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks()
  navigateTo.mockImplementation((options) => options.complete?.())
  redirectTo.mockImplementation((options) => options.complete?.())
  vi.stubGlobal('uni', { navigateTo, redirectTo, switchTab, showModal, addInterceptor })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('游客注册拦截与登录后去向', () => {
  it('允许四个底部页面和登录隐私入口，详情及功能页需要注册', async () => {
    const { isGuestAccessiblePage } = await import('./authAccess')
    for (const path of ['/pages/home/index', '/pages/works/index', '/pages/publish/index', '/pages/profile/index', '/pages/legal/index?section=privacy', '/pages/campus/index', '/pages/account/login', '/pages/account/phone']) expect(isGuestAccessiblePage(path)).toBe(true)
    for (const path of ['/pages/style/index', '/pages/match/index', '/pages/works/detail?id=work-01', '/pages/admin/operations', '/pages/workspace/calendar']) expect(isGuestAccessiblePage(path)).toBe(false)
  })

  it('点击功能先提示，取消继续浏览；连续点击不会叠加弹窗', async () => {
    const access = await import('./authAccess')
    expect(access.requireRegisteredAction()).toBe(false)
    expect(access.requireRegisteredAction()).toBe(false)
    expect(showModal).toHaveBeenCalledOnce()
    expect(showModal.mock.calls[0]?.[0].title).toBe('必须先注册才能使用')
    expect(navigateTo).not.toHaveBeenCalled()
    showModal.mock.calls[0]?.[0].success({ confirm: false })
    access.requireRegisteredAction()
    expect(showModal).toHaveBeenCalledTimes(2)
  })

  it('确认注册携带客户端和安全返回地址，我的登录可直接打开', async () => {
    const access = await import('./authAccess')
    access.requireRegisteredAction({ intent: 'artist', returnTo: '/pages/match/index?scene=photo' })
    showModal.mock.calls[0]?.[0].success({ confirm: true })
    expect(navigateTo).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/pages/account/login?intent=artist&returnTo=%2Fpages%2Fmatch%2Findex%3Fscene%3Dphoto' }))
    access.requestLogin({ returnTo: 'https://example.com/stolen' })
    expect(navigateTo).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/pages/account/login?intent=consumer' }))
  })

  it('注册完成读取实时身份，管理员始终进后台，不受客户端和returnTo影响', async () => {
    const access = await import('./authAccess')
    const state = { registered: false, role: 'CONSUMER' }
    access.configureAuthAccess(() => state)
    expect(access.completeLogin('/pages/style/index')).toBe(false)
    state.registered = true
    expect(access.requireRegisteredAction()).toBe(true)
    access.completeLogin('/pages/style/index')
    expect(redirectTo).toHaveBeenLastCalledWith({ url: '/pages/style/index' })
    state.role = 'PUBLISHER'; access.completeLogin('/pages/match/index')
    expect(redirectTo).toHaveBeenLastCalledWith({ url: '/pages/workspace/index' })
    state.role = 'ADMIN'; access.completeLogin('/pages/home/index')
    expect(redirectTo).toHaveBeenLastCalledWith({ url: '/pages/admin/operations' })
    state.role = 'CONSUMER'; access.completeLogin('/pages/admin/operations')
    expect(switchTab).toHaveBeenLastCalledWith({ url: '/pages/home/index' })
  })

  it('直接uni导航四种API均拦截，登录后恢复可达；重复安装不重复注册', async () => {
    const access = await import('./authAccess')
    const state = { registered: false, role: 'CONSUMER' }
    access.configureAuthAccess(() => state)
    access.installAuthNavigationInterceptors(); access.installAuthNavigationInterceptors()
    expect(addInterceptor.mock.calls.map(([name]) => name)).toEqual(['navigateTo', 'redirectTo', 'reLaunch', 'switchTab'])
    for (const [, interceptor] of addInterceptor.mock.calls) {
      expect(interceptor.invoke({ url: '/pages/profile/index' })).toBe(true)
      expect(interceptor.invoke({ url: '/pages/booking/create' })).toBe(false)
      state.registered = true
      expect(interceptor.invoke({ url: '/pages/booking/create' })).toBe(true)
      state.registered = false
    }
  })

  it('共享导航在动作前停止，未注册时不调用真实页面导航', async () => {
    const { navigate } = await import('./navigation')
    navigate('/pages/works/detail', { id: 'work-01' })
    expect(showModal).toHaveBeenCalledOnce(); expect(navigateTo).not.toHaveBeenCalled()
    navigate('/pages/legal/index', { section: 'privacy' })
    expect(navigateTo).toHaveBeenCalledWith({ url: '/pages/legal/index?section=privacy' })
  })

  it('快速重复点击只打开一个登录页，页面栈满时替换当前页', async () => {
    const access = await import('./authAccess')
    navigateTo.mockImplementation(() => {})
    access.requestLogin(); access.requestLogin()
    expect(navigateTo).toHaveBeenCalledOnce()
    const navigation = navigateTo.mock.calls[0]![0]
    navigation.fail({ errMsg: 'page stack limit' })
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({ url: '/pages/account/login?intent=consumer' }))
    access.requestLogin()
    expect(navigateTo).toHaveBeenCalledTimes(2)
  })
})

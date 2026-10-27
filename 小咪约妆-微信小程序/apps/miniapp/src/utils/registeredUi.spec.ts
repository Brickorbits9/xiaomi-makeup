import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse } from '@vue/compiler-sfc'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registeredUiAction } from './registeredUi'

const auth = vi.hoisted(() => ({ requireRegisteredAction: vi.fn() }))
vi.mock('./authAccess', () => auth)

beforeEach(() => auth.requireRegisteredAction.mockReset())

describe('交互先验证身份', () => {
  it('访客不改变本地选择、不打开权限、不执行业务请求', () => {
    auth.requireRegisteredAction.mockReturnValue(false)
    const state = { chosen: false }, permission = vi.fn(), request = vi.fn()
    registeredUiAction(() => { state.chosen = true; permission(); request() })
    expect(state.chosen).toBe(false)
    expect(permission).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
  it('完成验证后保留原始事件参数和返回值', () => {
    auth.requireRegisteredAction.mockReturnValue(true)
    const event = { detail: { value: 2 } }, handler = vi.fn((value) => value.detail.value)
    expect(registeredUiAction(handler, event)).toBe(2)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith(event)
  })
  it('退出登录后下一次点击立即重新拦截', () => {
    auth.requireRegisteredAction.mockReturnValueOnce(true).mockReturnValueOnce(false)
    const handler = vi.fn()
    registeredUiAction(handler)
    registeredUiAction(handler)
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

interface TemplateNode {
  type: number
  tag?: string
  props?: { type: number; name: string; arg?: { content: string }; exp?: { content: string } }[]
  children?: TemplateNode[]
}
const src = fileURLToPath(new URL('../', import.meta.url))
const pages = readdirSync(`${src}pages`, { recursive: true }).filter((path) => String(path).endsWith('.vue') && !String(path).startsWith('account/') && !['profile/index.vue', 'legal/index.vue'].includes(String(path))).map((path) => `pages/${path}`)
const components = ['HomePosters', 'ContactPanel', 'ArtworkCard', 'ArtistCard', 'MatchCandidateCard', 'BookingCard', 'MonthCalendar', 'CampusAreaOptions', 'CampusAreaPicker'].map((name) => `components/${name}.vue`)
const directActions = new Set(['goBack', 'goHome', 'goWorks', 'toHome', 'cancelCamera', 'clearSession', 'cancelLegalConsent', 'login'])

function nodes(file: string) {
  const { descriptor, errors } = parse(readFileSync(`${src}${file}`, 'utf8'))
  expect(errors, file).toEqual([])
  const list: { node: TemplateNode; ancestors: TemplateNode[] }[] = []
  function walk(node: TemplateNode, ancestors: TemplateNode[]) { list.push({ node, ancestors }); node.children?.forEach((child) => walk(child, [...ancestors, node])) }
  walk(descriptor.template!.ast as unknown as TemplateNode, [])
  return list
}

describe('原生与网页 UI 门禁覆盖', () => {
  it.each([...pages, ...components])('%s 的功能事件先经过统一门禁', (file) => {
    for (const { node } of nodes(file)) for (const prop of node.props || []) {
      if (prop.type !== 7 || prop.name !== 'on' || !prop.exp) continue
      const event = prop.arg?.content, expression = prop.exp.content
      if (['error', 'load', 'initdone', 'ready', 'cameraready'].includes(event || '')) continue
      if (file === 'components/HomePosters.vue' && event === 'change') continue
      if (file === 'components/CampusAreaPicker.vue' && event === 'tap' && expression === 'close') continue
      if (directActions.has(expression) || expression.includes("navigate('/pages/account/phone'")) continue
      if (file === 'pages/home/index.vue' && expression === 'openCampus') continue
      if (file === 'pages/campus/index.vue' && expression === 'openPrivacy') continue
      if (file === 'pages/style/index.vue' && expression === 'showPrivacy = !showPrivacy') continue
      expect(expression, `${file} @${event}`).toContain('registeredUiAction(')
    }
  })
  it.each(pages)('%s 的原生输入和选择控件对游客不可填写且有登录提示层', (file) => {
    for (const { node, ancestors } of nodes(file)) {
      if (['input', 'textarea', 'picker', 'switch', 'checkbox'].includes(node.tag || '')) {
        expect(node.props?.find((prop) => prop.type === 7 && prop.name === 'bind' && prop.arg?.content === 'disabled')?.exp?.content, file).toContain('!isRegistered()')
        expect(ancestors.some((parent) => parent.tag === 'RegisteredInputGuard'), file).toBe(true)
      }
      if (node.tag === 'ConsentCheckbox') expect(node.props?.some((prop) => prop.type === 7 && prop.name === 'bind' && prop.arg?.content === 'registration-required' && prop.exp?.content === 'true'), file).toBe(true)
    }
  })
  it('未开放校区以灰态展示，且没有点击事件或键盘焦点', () => {
    const disabled = nodes('components/CampusAreaOptions.vue').filter(({ node }) => node.props?.some((prop) => prop.type === 6 && prop.name === 'class' && (prop as unknown as { value?: { content?: string } }).value?.content?.includes('campus-option--disabled')))
    expect(disabled).toHaveLength(1)
    const node = disabled[0]!.node
    expect(node.tag).toBe('view')
    expect(node.props?.some((prop) => prop.type === 7 && prop.name === 'on')).toBe(false)
    expect(node.props?.some((prop) => prop.name === 'tabindex')).toBe(false)
    const source = readFileSync(`${src}components/CampusAreaOptions.vue`, 'utf8')
    expect(source).toContain('aria-disabled="true"')
    expect(source).toContain('name="location" tone="muted"')
    expect(source).toContain('暂未开放')
  })
  it('地区选择入口统一展示有序校区并且不使用原生可选停用地区', () => {
    for (const file of ['pages/home/index.vue', 'pages/match/index.vue', 'pages/publisher/editor.vue', 'pages/admin/operations.vue']) {
      const source = readFileSync(`${src}${file}`, 'utf8')
      expect(source, file).toContain('<CampusAreaPicker')
      expect(source, file).not.toMatch(/:range="[^"\n]*config\.areas/)
    }
    for (const file of ['pages/works/index.vue', 'pages/publisher/apply.vue']) expect(readFileSync(`${src}${file}`, 'utf8'), file).toContain('<CampusAreaOptions')
    expect(readFileSync(`${src}pages/home/index.vue`, 'utf8')).not.toContain('uni.showActionSheet')
  })
  it('游客可完整阅读隐私说明，化妆师入口统一转到登录页', () => {
    const legal = readFileSync(`${src}pages/legal/index.vue`, 'utf8')
    expect(legal).toContain('@tap="toggleSection(section[0])"')
    expect(legal).not.toContain('registeredUiAction(')
    const campus = readFileSync(`${src}pages/campus/index.vue`, 'utf8')
    expect(campus).toContain('@tap="openPrivacy"')
    expect(campus).toContain('campusPilot.studioStatus')
    const home = readFileSync(`${src}pages/home/index.vue`, 'utf8')
    expect(home).toContain('@tap="openCampus"')
    const workspace = readFileSync(`${src}pages/workspace/index.vue`, 'utf8')
    expect(workspace).not.toContain('store.signInAsPublisher()')
    expect(workspace).toContain("requestLogin({ intent: 'artist'")
  })
})

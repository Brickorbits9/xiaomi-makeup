import { nextTick, ref, watchEffect } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { captureAccountDraftSession, useAccountDraftReset } from './accountDraft'

function account(id = 'artist-a') { return { id, role: 'PUBLISHER', phoneBound: true, status: 'ACTIVE', personalProfile: { nickname: '本人' } } }

describe('账号边界内的未保存草稿', () => {
  it('退出及换号同步清空页内草稿，不修改已保存资料', () => {
    const current = ref<ReturnType<typeof account> | null>(account()), saved = { bio: '已保存介绍' }, draft = { bio: '' }
    const stop = useAccountDraftReset(() => current.value, () => { draft.bio = '' })
    draft.bio = '尚未保存的私人文字'
    current.value = null
    expect(draft.bio).toBe('')
    current.value = account('artist-b')
    expect(draft.bio).toBe('')
    expect(saved.bio).toBe('已保存介绍')
    stop()
  })
  it('角色、绑定、停用状态变化会清空；同账号昵称编辑不会丢失草稿', () => {
    const current = ref(account()), reset = vi.fn(), stop = useAccountDraftReset(() => current.value, reset)
    reset.mockClear()
    current.value.personalProfile.nickname = '新昵称'
    expect(reset).not.toHaveBeenCalled()
    current.value.role = 'CONSUMER'
    current.value.phoneBound = false
    current.value.status = 'DISABLED'
    expect(reset).toHaveBeenCalledTimes(3)
    stop()
  })
  it('新账号资料初次就绪时重新初始化，不显示上一账号的未保存资料', async () => {
    const current = ref<ReturnType<typeof account> | null>(account()), profile = ref({ bio: 'A 已保存' }), initialized = ref(false), draft = ref('')
    const stopReset = useAccountDraftReset(() => current.value, () => { initialized.value = false; draft.value = '' })
    const stopHydrate = watchEffect(() => { if (current.value && profile.value && !initialized.value) { draft.value = profile.value.bio; initialized.value = true } })
    expect(draft.value).toBe('A 已保存')
    draft.value = 'A 私有草稿'
    current.value = null
    expect(draft.value).toBe('')
    profile.value = { bio: 'B 已保存' }
    current.value = account('artist-b')
    await nextTick()
    expect(draft.value).toBe('B 已保存')
    stopHydrate(); stopReset()
  })
  it('迟到的相册或上传结果不再写入新账号的表单', async () => {
    let generation = 1, resolve!: (value: string) => void
    const isCurrent = captureAccountDraftSession({ getSessionGeneration: () => generation, isSessionCurrent: (value) => value === generation })
    const draft = { avatar: '' }, upload = vi.fn()
    const task = (async () => { const selected = await new Promise<string>((done) => { resolve = done }); if (!isCurrent()) return; upload(selected); draft.avatar = selected })()
    generation++
    resolve('上一账号选择的图片')
    await task
    expect(upload).not.toHaveBeenCalled()
    expect(draft.avatar).toBe('')
  })
  it('同一身份的上传结果仍可正常写入', () => {
    const isCurrent = captureAccountDraftSession({ getSessionGeneration: () => 2, isSessionCurrent: (value) => value === 2 })
    expect(isCurrent()).toBe(true)
  })
})

import * as fs from 'node:fs'
import * as sfc from '@vue/compiler-sfc'
import * as vue from 'vue'
import ts from 'typescript'
import * as vitest from 'vitest'
import * as contracts from '@makeup-tool/contracts'
import * as validation from '@makeup-tool/validation'
import * as accountDraft from '@/utils/accountDraft'
import * as confirmedAction from '@/utils/confirmedAction'

interface WorkspacePage
{
  busyId: vue.Ref<string>
  legalBookingId: vue.Ref<string>
  error: vue.Ref<string>
  update(id: string, status: contracts.BookingStatus): Promise<void>
  acceptBookingConsent(receipt: Pick<contracts.LegalConsentReceipt, 'id'>): Promise<void>
}

const descriptor = sfc.parse(fs.readFileSync(new URL('./index.vue', import.meta.url), 'utf8')).descriptor
const setupSource = descriptor.scriptSetup?.content
if (!setupSource) throw new Error('工作台缺少 script setup')
const parsedSource = ts.createSourceFile('workspace.ts', setupSource, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS)
const setupBody = parsedSource.statements.filter(statement => !ts.isImportDeclaration(statement)).map(statement => statement.getText(parsedSource)).join('\n')
const compiledSetup = ts.transpileModule(setupBody,
{
  compilerOptions:
  {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.None,
  },
}).outputText
const scopes: vue.EffectScope[] = []

function deferredReply()
{
  let resolve!: () => void
  const promise = new Promise<void>(accept =>
  {
    resolve = accept
  })
  const reply =
  {
    promise,
    resolve,
  }
  return reply
}

function createAccount(id: string)
{
  const account =
  {
    id,
    role: contracts.UserRole.PUBLISHER,
    status: contracts.AccountStatus.ACTIVE,
    phoneBound: true,
    personalProfile:
    {
      gender: 'female',
    },
  }
  return account
}

function createWorkspace()
{
  let generation = 0
  const store = vue.reactive(
  {
    account: createAccount('artist-a'),
    currentPublisher:
    {
      serviceGenderScope: 'same_gender',
    },
    updateBooking: vitest.vi.fn(() => Promise.resolve()),
    getSessionGeneration: () => generation,
    isSessionCurrent: (value: number) => value === generation,
  })
  const dependencies =
  {
    ref: vue.ref,
    computed: vue.computed,
    useAccountDraftReset: accountDraft.useAccountDraftReset,
    captureAccountDraftSession: accountDraft.captureAccountDraftSession,
    useMakeupToolStore: () => store,
    useConfirmedAction: () => confirmedAction.createConfirmedAction(store).run,
    usePrivatePageLoad: () => vitest.vi.fn(),
    onHide: vitest.vi.fn(),
    BookingStatus: contracts.BookingStatus,
    ReviewStatus: contracts.ReviewStatus,
    UserRole: contracts.UserRole,
    isGender: validation.isGender,
    bookingCalendarDate: validation.bookingCalendarDate,
    bookingOverlaps: validation.bookingOverlaps,
  }
  const evaluateSetup = new Function(...Object.keys(dependencies), `${compiledSetup}\nreturn (\n{\nbusyId, legalBookingId, error, update, acceptBookingConsent\n}\n)`)
  const scope = vue.effectScope()
  scopes.push(scope)
  const page = scope.run(() => evaluateSetup(...Object.values(dependencies))) as WorkspacePage
  const workspace =
  {
    page,
    store,
    switchAccount(id: string)
    {
      generation++
      store.account = createAccount(id)
    },
  }
  return workspace
}

vitest.afterEach(() =>
{
  scopes.splice(0).forEach(scope => scope.stop())
})

vitest.describe('化妆师工作台接单期间切换账号', () =>
{
  vitest.it('正常完成接单后解除忙碌状态', async () =>
  {
    const workspace = createWorkspace()
    const response = deferredReply()
    workspace.store.updateBooking.mockReturnValueOnce(response.promise)
    await workspace.page.update('booking-a', contracts.BookingStatus.CONFIRMED)
    const pending = workspace.page.acceptBookingConsent(
    {
      id: 'receipt-a',
    })
    vitest.expect(workspace.page.busyId.value).toBe('booking-a')
    vitest.expect(workspace.page.legalBookingId.value).toBe('')
    vitest.expect(workspace.store.updateBooking).toHaveBeenCalledWith('booking-a', contracts.BookingStatus.CONFIRMED, '', 'receipt-a')
    response.resolve()
    await pending
    vitest.expect(workspace.page.busyId.value).toBe('')
    vitest.expect(workspace.page.error.value).toBe('')
  })

  vitest.it('请求未完成时切换账号，新账号仍可再次接单', async () =>
  {
    const workspace = createWorkspace()
    const oldResponse = deferredReply()
    workspace.store.updateBooking.mockReturnValueOnce(oldResponse.promise)
    await workspace.page.update('booking-a', contracts.BookingStatus.CONFIRMED)
    const oldPending = workspace.page.acceptBookingConsent(
    {
      id: 'receipt-a',
    })
    workspace.switchAccount('artist-b')
    vitest.expect(workspace.page.busyId.value).toBe('')
    await workspace.page.update('booking-b', contracts.BookingStatus.CONFIRMED)
    vitest.expect(workspace.page.legalBookingId.value).toBe('booking-b')
    await workspace.page.acceptBookingConsent(
    {
      id: 'receipt-b',
    })
    vitest.expect(workspace.store.updateBooking).toHaveBeenNthCalledWith(2, 'booking-b', contracts.BookingStatus.CONFIRMED, '', 'receipt-b')
    oldResponse.resolve()
    await oldPending
    vitest.expect(workspace.page.busyId.value).toBe('')
  })

  vitest.it('旧账号晚响应不会解除新账号仍在进行的接单状态', async () =>
  {
    const workspace = createWorkspace()
    const oldResponse = deferredReply()
    const newResponse = deferredReply()
    workspace.store.updateBooking.mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(newResponse.promise)
    await workspace.page.update('booking-a', contracts.BookingStatus.CONFIRMED)
    const oldPending = workspace.page.acceptBookingConsent(
    {
      id: 'receipt-a',
    })
    workspace.switchAccount('artist-b')
    await workspace.page.update('booking-b', contracts.BookingStatus.CONFIRMED)
    const newPending = workspace.page.acceptBookingConsent(
    {
      id: 'receipt-b',
    })
    vitest.expect(workspace.page.busyId.value).toBe('booking-b')
    oldResponse.resolve()
    await oldPending
    vitest.expect(workspace.page.busyId.value).toBe('booking-b')
    await workspace.page.update('booking-c', contracts.BookingStatus.CONFIRMED)
    vitest.expect(workspace.page.legalBookingId.value).toBe('')
    vitest.expect(workspace.store.updateBooking).toHaveBeenCalledTimes(2)
    newResponse.resolve()
    await newPending
    vitest.expect(workspace.page.busyId.value).toBe('')
  })
})

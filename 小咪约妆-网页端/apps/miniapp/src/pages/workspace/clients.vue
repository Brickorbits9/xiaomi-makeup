<script setup lang="ts">
import BrandLoading from '@/components/BrandLoading.vue'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { registeredUiAction } from '@/utils/registeredUi'
import { useConfirmedAction } from '@/utils/useConfirmedAction'
import RegisteredInputGuard from '@/components/RegisteredInputGuard.vue'
import { isRegistered } from '@/utils/authAccess'

import InfoNote from '@/components/InfoNote.vue'
import PageIntro from '@/components/PageIntro.vue'
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { UserRole, type ClientRecord, type ClientRecordInput } from '@makeup-tool/contracts'
import EmptyState from '@/components/EmptyState.vue'
import MakeupToolButton from '@/components/MakeupToolButton.vue'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'
import ConsentCheckbox from '@/components/ConsentCheckbox.vue'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { navigate } from '@/utils/navigation'
import { usePrivatePageLoad } from '@/components/usePrivatePageLoad'
import { waitForPrivateLoads } from '@/components/privatePageLoader'
const store = useMakeupToolStore()
const confirmAction = useConfirmedAction(store)
const query = ref('')
const sourceBookingId = ref('')
const sourceContactEmail = ref('')
const showEditor = ref(false)
const loading = ref(false)
const saving = ref(false)
const deletingId = ref('')
const error = ref('')
const emptyForm = (): ClientRecordInput => ({ name: '', phone: '', wechatId: '', preferences: '', preparationNotes: '', consentConfirmed: false })
const form = reactive<ClientRecordInput>(emptyForm())
useAccountDraftReset(() => store.account, () => {
  for (const key of Object.keys(form)) delete (form as unknown as Record<string, unknown>)[key]
  Object.assign(form, emptyForm()); query.value = ''; showEditor.value = false; sourceContactEmail.value = ''; error.value = ''; saving.value = false; loading.value = false
})
const allowed = computed(() => store.signedIn && store.sessionRole === UserRole.PUBLISHER)
const items = computed(() => store.clients.filter((item) => `${item.name} ${item.preferences}`.toLowerCase().includes(query.value.trim().toLowerCase())))
onLoad((params) => { sourceBookingId.value = String(params?.bookingId || '') })
const load = usePrivatePageLoad({
  readyKey: () => allowed.value && store.identityVerified ? `${store.account?.id}:${store.sessionRole}` : '',
  onReady: () => store.setPortalRole('artist'),
  load: loadData,
})
async function loadData(silent: boolean, isCurrent: () => boolean) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    const sourceId = sourceBookingId.value
    await waitForPrivateLoads([store.loadClients(), sourceId ? store.loadBookings('artist') : Promise.resolve()])
    if (!isCurrent()) return
    if (sourceId) {
      const booking = store.bookings.find((item) => item.id === sourceId)
      if (booking?.archiveConsent && ['CONFIRMED', 'COMPLETED'].includes(booking.status)) {
        const existing = store.clients.find((item) => item.sourceBookingId === booking.id)
        if (existing) edit(existing)
        else {
          newRecord()
          Object.assign(form, { sourceBookingId: booking.id, name: booking.consumerName, phone: booking.contactPhone || '', preparationNotes: booking.notes, consentConfirmed: true }); sourceContactEmail.value = booking.contactEmail || ''
        }
      }
      sourceBookingId.value = ''
    }
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : '客户档案加载失败'
  } finally {
    if (!silent) loading.value = false
  }
}
function newRecord() { sourceContactEmail.value = ''; delete form.id; delete form.sourceBookingId; Object.assign(form, emptyForm()); showEditor.value = true; error.value = '' }
function edit(item: ClientRecord) { sourceContactEmail.value = ''; delete form.id; delete form.sourceBookingId; Object.assign(form, { ...item }); showEditor.value = true; error.value = '' }
async function save() { if (saving.value) return; if (!store.identityVerified) { navigate('/pages/account/phone', { intent: 'artist' }); return }; const isCurrent = captureAccountDraftSession(store); saving.value = true; error.value = ''; try { await store.saveClient({ ...form }); if (!isCurrent()) return; showEditor.value = false; uni.showToast({ title: '档案已保存', icon: 'success' }) } catch (cause) { if (isCurrent()) error.value = cause instanceof Error ? cause.message : '保存失败，请检查填写内容' } finally { if (isCurrent()) saving.value = false } }
async function remove(id: string) {
  await confirmAction(
    () => uni.showModal({ title: '删除客户档案？', content: '这会删除你的私有偏好与准备记录，预约历史仍保留。', confirmText: '删除档案' }),
    async (result) => {
      if (!result.confirm) return
      deletingId.value = id
      try { await store.deleteClient(id) }
      finally { deletingId.value = '' }
    },
    (cause) => { error.value = cause instanceof Error ? cause.message : '删除失败' },
  )
}
</script>
<template>
  <view class="page"><MakeupToolHeader back title="私有客户档案"/><PageIntro kicker="CLIENT NOTES" title="客户档案" description="已获授权，仅你可见。" icon="shield" /><EmptyState v-if="!allowed" title="请进入化妆师端" description="客户档案仅由本人账户管理，不公开展示。" action="去工作台" @action="registeredUiAction(() => { navigate('/pages/workspace/index') })"/><template v-else><view v-if="!store.identityVerified" class="binding-alert surface"><view><text>先验证本人账户</text><text>验证后使用化妆师私有工作区。</text></view><button @tap="navigate('/pages/account/phone', { intent: 'artist' })">去绑定 <XiamiIcon name="chevron-right" :size="16"/></button></view><InfoNote title="建档须知">仅本人可见；获得授权后记录服务准备，不记录证件、病史等敏感资料。</InfoNote><view v-if="!showEditor" class="clients-toolbar"><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="query" class="input" aria-label="搜索客户称呼或偏好" maxlength="60" placeholder="搜索称呼或风格偏好"/></RegisteredInputGuard><button @tap="registeredUiAction(newRecord, $event)"><XiamiIcon name="plus" tone="white" :size="18"/><text>建档</text></button></view><view v-if="showEditor" class="client-editor surface"><view class="form-heading"><text>{{ form.id ? '编辑客户档案' : '新建客户档案' }}</text><button :disabled="isRegistered() && (saving)" @tap="registeredUiAction(() => { showEditor = false })">收起</button></view><text class="field-label">客户称呼 *</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.name" class="input" aria-label="客户称呼" maxlength="40" placeholder="客户认可的称呼"/></RegisteredInputGuard><view class="form-columns"><view><text v-if="sourceContactEmail" class="field-help">本预约通过邮箱联络：{{ sourceContactEmail }}。手机号未提供，可留空。</text><text class="field-label">联系电话（可选）</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.phone" class="input" aria-label="客户电话" type="text" maxlength="30" placeholder="客户授权提供"/></RegisteredInputGuard></view><view><text class="field-label">微信号</text><RegisteredInputGuard kind="input"><input :disabled="!isRegistered()" v-model="form.wechatId" class="input" aria-label="客户微信号" maxlength="60" placeholder="可选"/></RegisteredInputGuard></view></view><text class="field-label">风格与服务偏好</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.preferences" class="textarea" aria-label="客户风格与服务偏好" maxlength="500" placeholder="例如：喜欢自然妆、雾面底妆、暖调服装"/></RegisteredInputGuard><text class="field-label">下次妆前准备</text><RegisteredInputGuard kind="textarea"><textarea :disabled="!isRegistered()" v-model="form.preparationNotes" class="textarea" aria-label="下次妆前准备" maxlength="500" placeholder="例如：提前确认服装，准备浅色发饰，预留发型时间"/></RegisteredInputGuard><ConsentCheckbox :registration-required="true" v-model="form.consentConfirmed">我已获得客户对建立及保存这些资料的授权，并会按客户要求更新或删除。</ConsentCheckbox><text v-if="form.sourceBookingId" class="field-help">本档案关联了客户已授权的预约。</text><text v-if="error" class="form-error">{{ error }}</text><MakeupToolButton :loading="saving" loading-label="正在保存客户档案" @tap="registeredUiAction(save, $event)">保存私有档案</MakeupToolButton></view><view v-if="error && !showEditor" class="form-error"><text>{{ error }}</text><button @tap="registeredUiAction(() => { load() })">重新加载</button></view><BrandLoading v-if="loading" label="正在准备客户档案" /><view v-else-if="items.length && !showEditor" class="stack"><view v-for="item in items" :key="item.id" class="client-card surface"><view class="client-card__head"><view class="record-identity"><XiamiIcon name="user" :size="26"/><text>{{ item.name }}</text></view><text>私有档案</text></view><text v-if="item.phone || item.wechatId" class="client-card__contact">{{ [item.phone, item.wechatId ? `微信 ${item.wechatId}` : ''].filter(Boolean).join(' · ') }}</text><view v-if="item.preferences"><text>偏好</text><text>{{ item.preferences }}</text></view><view v-if="item.preparationNotes"><text>妆前准备</text><text>{{ item.preparationNotes }}</text></view><BrandLoading v-if="deletingId === item.id" variant="inline" label="正在删除档案" /><view class="client-card__actions"><button @tap="registeredUiAction(() => { edit(item) })">编辑档案</button><button :disabled="isRegistered() && Boolean(deletingId)" @tap="registeredUiAction(() => { remove(item.id) })">删除</button></view></view></view><EmptyState v-else-if="!showEditor && !loading" :title="query ? '没有匹配的客户档案' : '还没有客户档案'" description="可从已授权预约导入，或获得授权后新建。" action="新建档案" @action="registeredUiAction(newRecord, $event)"/></template></view>
</template>
<style scoped lang="scss">
.clients-toolbar { display: flex; gap: 12rpx; align-items: center; margin: 24rpx 0; }
.clients-toolbar input { flex: 1; min-width: 0; font-size: 13px; }
.clients-toolbar button { flex: none; min-height: 92rpx; margin: 0; padding: 20rpx; border-radius: 22rpx; background: var(--makeup-sage-deep); color: #fff; font-size: 13px; }
.client-editor { margin-bottom: 24rpx; padding: 24rpx; }
.client-card { padding: 26rpx; }
.client-card__head { display: flex; align-items: center; justify-content: space-between; gap: 14rpx; }
.client-card__head > text:first-child { font-size: 16px; font-weight: 750; }
.client-card__head > text:last-child { padding: 6rpx 14rpx; border-radius: 99rpx; background: var(--makeup-sky-soft); color: var(--makeup-secondary); font-size: 12px; }
.client-card__contact { display: block; margin-top: 8rpx; color: var(--makeup-secondary); font-size: 12px; overflow-wrap: anywhere; }
.client-card > view:not(.client-card__head):not(.client-card__actions) { margin-top: 18rpx; display: flex; flex-direction: column; gap: 4rpx; font-size: 13px; }
.client-card > view > text:nth-child(2) { color: var(--makeup-secondary); }
.client-card__actions { display: flex; gap: 14rpx; margin-top: 24rpx; }
.client-card__actions button { min-height: 76rpx; margin: 0; padding: 14rpx 20rpx; border-radius: 18rpx; background: var(--makeup-sky-soft); color: var(--makeup-sage-deep); font-size: 12px; }
.client-card__actions button:last-child { background: transparent; color: var(--makeup-error); }

.clients-intro { display: flex; align-items: flex-start; gap: 18rpx; padding: 22rpx 0 12rpx; }
.clients-intro > view { display: flex; flex-direction: column; gap: 10rpx; }
.clients-intro > view > text:first-child { font-size: 17px; font-weight: 700; }
.clients-intro > view > text:last-child { font-size: 15px; color: var(--makeup-secondary); }
.clients-toolbar input { font-size: 15px; }
.clients-toolbar button { min-height: 96rpx; padding: 18rpx; display: flex; align-items: center; gap: 8rpx; border-radius: 12rpx; font-size: 15px; }
.client-editor { padding: 24rpx; border-radius: 12rpx; }
.client-card { padding: 24rpx 0; border: 0; border-radius: 0; border-bottom: 1rpx solid var(--makeup-border); background: transparent; }
.client-card__head > text:first-child { font-size: 17px; }
.client-card__head > text:last-child { border-radius: 6rpx; font-size: 13px; background: transparent; padding: 0; }
.client-card__contact { font-size: 15px; }
.client-card > view:not(.client-card__head):not(.client-card__actions) { font-size: 15px; }
.client-card__actions { gap: 12rpx; margin-top: 16rpx; }
.client-card__actions button { min-height: 88rpx; font-size: 13px; border-radius: 10rpx; }

.record-identity { display: flex; align-items: center; gap: 20rpx; min-width: 0; font-size: 16px; font-weight: 600; }
</style>

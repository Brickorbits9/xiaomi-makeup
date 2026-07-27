<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { ContentReviewStatus, ServiceType, UserRole, type ArtworkRecord } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import ArtworkVisual from '@/components/ArtworkVisual.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { currency } from '@/utils/format'
import { getMyArtworks, publishArtwork, runtimeConfig, uploadImages } from '@/services/api'

const store = useAphroStore()
const tab = ref<'post' | 'service'>('post')
const showForm = ref(false)
const form = reactive({ title: '', content: '', tags: ['写真'] as string[], imagePaths: [] as string[], price: 399, serviceType: ServiceType.PORTRAIT })
const submitting = ref(false)
const remoteArtworks = ref<ArtworkRecord[]>([])
const ownPosts = computed(() => store.posts.filter((post) => post.artistId === store.managedArtistId))
const ownServices = computed(() => store.services.filter((service) => service.artistId === store.managedArtistId))
const statusLabel: Record<ContentReviewStatus, string> = { DRAFT: '草稿', PENDING: '审核中', APPROVED: '已发布', REJECTED: '已驳回', HIDDEN: '已停用' }
const statusTone = (status: ContentReviewStatus): 'gold' | 'success' | 'risk' | 'muted' => status === ContentReviewStatus.APPROVED ? 'success' : status === ContentReviewStatus.REJECTED ? 'risk' : status === ContentReviewStatus.PENDING ? 'gold' : 'muted'
const remoteStatusLabel: Record<string, string> = { PENDING: '审核中', APPROVED: '已发布', REJECTED: '已驳回' }
const remoteStatusTone = (status: string): 'gold' | 'success' | 'risk' => status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'risk' : 'gold'
onLoad((options) => { tab.value = options?.tab === 'service' ? 'service' : 'post' })
onShow(async () => { if (runtimeConfig.isApi) { try { remoteArtworks.value = (await getMyArtworks()).items } catch { remoteArtworks.value = [] } } })
function act(run: () => void, message: string) { try { run(); uni.showToast({ title: message, icon: 'none' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '操作失败', icon: 'none' }) } }
async function chooseArtworkImages() { const result = await uni.chooseImage({ count: Math.max(1, 9-form.imagePaths.length), sizeType: ['compressed'], sourceType: ['album','camera'] }); form.imagePaths = [...form.imagePaths, ...result.tempFilePaths].slice(0,9) }
async function createPost() {
  if (!runtimeConfig.isApi) { try { store.createPostDraft({ title: form.title, content: form.content, tags: [...form.tags] }); form.title = ''; form.content = ''; showForm.value = false; uni.showToast({ title: '作品草稿已保存', icon: 'none' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '保存失败', icon: 'none' }) }; return }
  if (!form.imagePaths.length || !form.content.trim()) return uni.showToast({ title: '请上传作品并填写说明', icon: 'none' })
  submitting.value = true; uni.showLoading({ title: '正在上传作品' })
  try { const images = await uploadImages(form.imagePaths); const artwork = await publishArtwork({ images, description: `${form.title.trim()}\n${form.content.trim()}`.trim(), price: form.price, serviceType: form.serviceType }); remoteArtworks.value.unshift(artwork); form.title=''; form.content=''; form.imagePaths=[]; showForm.value=false; uni.showToast({title:'作品已提交审核',icon:'success'}) }
  catch(error){ uni.showToast({title:error instanceof Error?error.message:'上传失败',icon:'none'}) }
  finally { uni.hideLoading(); submitting.value=false }
}
</script>
<template>
  <view class="page">
    <AphroHeader back title="内容管理" eyebrow="STUDIO CONTENT" />
    <template v-if="store.activeRole === UserRole.ARTIST">
      <view class="tabs"><button :class="{ active: tab === 'post' }" @tap="tab = 'post'">作品管理</button><button :class="{ active: tab === 'service' }" @tap="tab = 'service'">服务管理</button></view>
      <template v-if="tab === 'post'">
        <AphroButton class="new-button" variant="secondary" @tap="showForm = !showForm">{{ showForm ? '收起新作品' : '＋ 新建作品草稿' }}</AphroButton>
        <view v-if="showForm" class="post-form surface"><text class="field-label">作品标题 *</text><input v-model="form.title" class="input" placeholder="例如：毕业季清透妆发" /><text class="field-label">作品说明</text><textarea v-model="form.content" class="textarea" placeholder="说明场景、妆面与造型思路" /><template v-if="runtimeConfig.isApi"><text class="field-label">作品图片 *</text><view class="upload-row"><image v-for="path in form.imagePaths" :key="path" :src="path" mode="aspectFill"/><button v-if="form.imagePaths.length<9" @tap="chooseArtworkImages">＋<text>上传图片</text></button></view><text class="field-label">服务类型 *</text><picker :range="['婚礼妆','写真妆','日常妆','活动妆']" @change="form.serviceType=[ServiceType.WEDDING,ServiceType.PORTRAIT,ServiceType.DAILY,ServiceType.EVENT][Number($event.detail.value)]!"><view class="input">{{({WEDDING:'婚礼妆',PORTRAIT:'写真妆',DAILY:'日常妆',EVENT:'活动妆'} as Record<string,string>)[form.serviceType]}}</view></picker><text class="field-label">参考价格 *</text><input v-model.number="form.price" class="input" type="digit" /></template><template v-else><text class="field-label">标签</text><view class="chips"><button v-for="tag in ['写真', '舞台', '清冷', '角色还原']" :key="tag" class="chip" :class="{ 'chip--active': form.tags.includes(tag) }" @tap="form.tags = form.tags.includes(tag) ? form.tags.filter((item) => item !== tag) : [...form.tags, tag]">{{ tag }}</button></view><view class="test-banner">演示素材使用设计占位；正式发布必须上传拥有展示权的作品图片。</view></template><AphroButton :disabled="submitting" @tap="createPost">{{runtimeConfig.isApi?'上传并提交审核':'保存草稿'}}</AphroButton></view>
        <view v-if="runtimeConfig.isApi" class="content-list"><view v-for="post in remoteArtworks" :key="post.id" class="post-item"><image class="remote-image" :src="post.images[0]" mode="aspectFill"/><view class="post-item__body"><text>{{post.description.split('\n')[0]}}</text><text>{{currency(post.price)}}</text><StatusBadge :label="remoteStatusLabel[post.status] || '审核中'" :tone="remoteStatusTone(post.status)"/></view></view><EmptyState v-if="!remoteArtworks.length" title="还没有作品" description="上传第一份作品，审核通过后会进入社区。"/></view>
        <view v-else class="content-list"><view v-for="post in ownPosts" :key="post.id" class="post-item"><view class="post-item__visual"><ArtworkVisual :tone="post.media[0]?.tone" :src="post.media[0]?.url" :alt="post.title" height="150rpx" :label="post.tags[0]" /></view><view class="post-item__body"><text>{{ post.title }}</text><text>{{ post.tags.join(' · ') }}</text><StatusBadge :label="statusLabel[post.reviewStatus]" :tone="statusTone(post.reviewStatus)" /></view><button v-if="[ContentReviewStatus.DRAFT, ContentReviewStatus.REJECTED].includes(post.reviewStatus)" @tap="act(() => store.submitPostForReview(post.id), '作品已提交人工审核')">提交审核</button></view></view>
      </template>
      <template v-else>
        <view class="service-note">服务价格、加项与准备要求正式发布前需要平台审核。这里演示启用 / 停用状态。</view>
        <view class="content-list"><view v-for="service in ownServices" :key="service.id" class="service-item"><view><text>{{ service.name }}</text><text>{{ currency(service.priceFrom) }} 起 · {{ service.durationMin }} 分钟</text><text>{{ service.summary }}</text></view><StatusBadge :label="statusLabel[service.status]" :tone="statusTone(service.status)" /><button @tap="act(() => store.toggleServiceVisibility(service.id), service.status === ContentReviewStatus.APPROVED ? '服务已停用' : '服务已重新启用')">{{ service.status === ContentReviewStatus.APPROVED ? '停用' : '启用' }}</button></view></view>
      </template>
    </template>
    <EmptyState v-else title="无权管理内容" description="普通用户不能发布作品或创建服务。" />
  </view>
</template>
<style scoped lang="scss">
.tabs { margin: 24rpx 0; display: flex; border-bottom: 1rpx solid var(--aphro-line); }.tabs button { flex: 1; min-height: 88rpx; margin: 0; padding: 0; border-bottom: 3rpx solid transparent; background: transparent; color: var(--aphro-muted); font-size: 24rpx; }.tabs button.active { border-color: var(--aphro-gold); color: var(--aphro-graphite); font-weight: 600; }.new-button { margin-bottom: 20rpx; }.post-form { margin-bottom: 28rpx; padding: 26rpx; }.content-list { border-top: 1rpx solid var(--aphro-line); }.post-item { min-height: 190rpx; padding: 20rpx 0; display: flex; align-items: center; gap: 16rpx; border-bottom: 1rpx solid var(--aphro-line); }.post-item__visual { width: 130rpx; flex: none; overflow: hidden; border-radius: 10rpx; }.post-item__body { flex: 1; min-width: 0; }.post-item__body > text { display: block; }.post-item__body > text:first-child { font-family: "Songti SC", STSong, serif; font-size: 26rpx; }.post-item__body > text:nth-child(2) { margin: 5rpx 0 8rpx; color: var(--aphro-muted); font-size: 19rpx; }.post-item > button, .service-item > button { min-width: 100rpx; min-height: 72rpx; margin: 0; padding: 0 14rpx; border: 1rpx solid var(--aphro-line); border-radius: 10rpx; background: transparent; color: var(--aphro-muted); font-size: 20rpx; }
.service-note { margin-bottom: 24rpx; padding: 22rpx; border-left: 4rpx solid var(--aphro-gold); background: rgba(181,154,106,.08); color: var(--aphro-muted); font-size: 22rpx; }.service-item { min-height: 150rpx; padding: 24rpx 0; display: flex; align-items: center; gap: 14rpx; border-bottom: 1rpx solid var(--aphro-line); }.service-item > view { flex: 1; min-width: 0; }.service-item > view text { display: block; }.service-item > view text:first-child { font-family: "Songti SC", STSong, serif; font-size: 28rpx; }.service-item > view text:nth-child(2) { margin-top: 5rpx; color: var(--aphro-gold); font-size: 21rpx; }.service-item > view text:nth-child(3) { margin-top: 5rpx; overflow: hidden; color: var(--aphro-muted); font-size: 20rpx; text-overflow: ellipsis; white-space: nowrap; }
.upload-row{display:flex;flex-wrap:wrap;gap:12rpx}.upload-row image,.upload-row button,.remote-image{width:130rpx;height:150rpx;margin:0;border-radius:10rpx;background:var(--aphro-stone)}.upload-row button{display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--aphro-gold);font-size:30rpx}.upload-row button text{font-size:18rpx}.remote-image{flex:none}
</style>

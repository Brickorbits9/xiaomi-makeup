<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { ReportReason, type ArtworkRecord } from '@aphro/contracts'
import { storeToRefs } from 'pinia'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import ArtworkVisual from '@/components/ArtworkVisual.vue'
import EmptyState from '@/components/EmptyState.vue'
import { ensureApiSession, getArtwork, getArtworkComments, publishArtworkComment, runtimeConfig, submitReport, type ArtworkComment } from '@/services/api'
import { useAphroStore } from '@/stores/aphro'
import { currency } from '@/utils/format'
import { navigate } from '@/utils/navigation'

const store = useAphroStore()
const uniApi = uni
const { likedPostIds, favoritePostIds } = storeToRefs(store)
const postId = ref('')
const isRemote = ref(false)
const remoteArtwork = ref<ArtworkRecord | null>(null)
const remoteComments = ref<ArtworkComment[]>([])
const commentText = ref('')
const loading = ref(false)
const post = computed(() => store.getPost(postId.value))
const artist = computed(() => post.value ? store.getArtist(post.value.artistId) : undefined)
const comments = computed(() => store.comments.filter((item) => item.postId === postId.value))

onLoad((options) => {
  postId.value = typeof options?.id === 'string' ? options.id : ''
  isRemote.value = options?.remote === '1' && runtimeConfig.isApi
  if (isRemote.value) void loadRemote()
})
async function loadRemote(){loading.value=true;try{const [art,commentPage]=await Promise.all([getArtwork(postId.value),getArtworkComments(postId.value)]);remoteArtwork.value=art;remoteComments.value=commentPage.items}catch{uni.showToast({title:'作品暂不可查看',icon:'none'})}finally{loading.value=false}}
async function submitComment() {
  try {
    if (isRemote.value) { await ensureApiSession(); const comment=await publishArtworkComment(postId.value,commentText.value); remoteComments.value.unshift(comment) }
    else store.addComment(postId.value, commentText.value)
    commentText.value = ''; uni.showToast({ title: '评论已发布', icon: 'none' })
  } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '发布失败', icon: 'none' }) }
}
async function reportArtwork(){
  const labels=['色情内容','虚假信息','盗用作品','诈骗','其他']
  const values=[ReportReason.SEXUAL_CONTENT,ReportReason.FALSE_INFORMATION,ReportReason.STOLEN_WORK,ReportReason.FRAUD,ReportReason.OTHER]
  try{const choice=await uni.showActionSheet({itemList:labels});await ensureApiSession();await submitReport({targetType:'ARTWORK',targetId:postId.value,reason:values[choice.tapIndex]!});uni.showToast({title:'举报已提交',icon:'success'})}catch(error){if(error && typeof error==='object' && 'errMsg' in error && String(error.errMsg).includes('cancel'))return;uni.showToast({title:error instanceof Error?error.message:'举报失败',icon:'none'})}
}
function bookSame() { if (!post.value || !artist.value) return; if (post.value.linkedServiceId) navigate('/pages/booking/index', { artistId: artist.value.id, serviceId: post.value.linkedServiceId }); else navigate('/pages/artist/index', { id: artist.value.id }) }
</script>
<template>
  <view class="page detail-page">
    <AphroHeader back title="作品详情" eyebrow="GALLERY" />
    <template v-if="isRemote && remoteArtwork">
      <view class="artwork"><ArtworkVisual :src="remoteArtwork.images[0]" :alt="remoteArtwork.description" tone="pearl" height="820rpx" label="APHRO" /></view>
      <view class="creator"><view class="creator__avatar">{{(remoteArtwork.artist?.nickname||'A').slice(0,1)}}</view><view class="creator__info"><view><text class="creator__name">{{remoteArtwork.artist?.nickname||'Aphro 化妆师'}}</text><text class="creator__verified">✦ Aphro 认证</text></view></view></view>
      <view class="content"><text class="content__title">{{remoteArtwork.description.split('\n')[0]}}</text><text class="content__body">{{remoteArtwork.description}}</text><text class="content__price">{{currency(remoteArtwork.price)}} 起</text></view>
      <view class="actions"><button @tap="reportArtwork"><text>!</text>举报</button><text class="actions__note">举报将进入管理员人工处理</text></view>
      <view class="comments"><text class="comments__title">评论 · {{remoteComments.length}}</text><view v-for="comment in remoteComments" :key="comment.id" class="comment"><text class="comment__name">{{comment.author?.nickname||'Aphro 用户'}}</text><text class="comment__body">{{comment.content}}</text></view><view class="comment-box"><input v-model="commentText" placeholder="友善交流，不发布联系方式" confirm-type="send" @confirm="submitComment"/><button @tap="submitComment">发布</button></view></view>
    </template>
    <template v-else-if="post && artist">
      <view class="artwork"><ArtworkVisual :src="post.media[0]?.url" :alt="post.media[0]?.alt || post.title" :tone="post.media[0]?.tone" height="820rpx" :label="post.tags[0]" /></view>
      <view class="creator" @tap="navigate('/pages/artist/index', { id: artist.id })"><view class="creator__avatar" :class="`creator__avatar--${artist.coverTone}`">{{ artist.displayName.slice(0, 1) }}</view><view class="creator__info"><view><text class="creator__name">{{ artist.displayName }}</text><text class="creator__verified">✦ Aphro 认证</text></view><text class="creator__area">{{ artist.areaName }}</text></view><text class="creator__arrow">›</text></view>
      <view class="content"><text class="content__title">{{ post.title }}</text><text class="content__body">{{ post.content }}</text><view class="tags"><text v-for="tag in post.tags" :key="tag"># {{ tag }}</text></view><text class="content__area">⌾ {{ post.areaName }}</text></view>
      <view class="actions"><button :class="{ active: likedPostIds.includes(post.id) }" @tap="store.toggleLike(post.id)"><text>♡</text>{{ post.metrics.likes }}</button><button :class="{ active: favoritePostIds.includes(post.id) }" @tap="store.toggleFavorite(post.id)"><text>◇</text>{{ post.metrics.favorites }}</button><text class="actions__note">互动仅用于作品发现</text></view>
      <view class="comments"><text class="comments__title">评论 · {{ post.metrics.comments }}</text><view v-for="comment in comments" :key="comment.id" class="comment"><text class="comment__name">{{ comment.nickname }}</text><text class="comment__body">{{ comment.content }}</text></view><view class="comment-box"><input v-model="commentText" placeholder="友善交流，不发布联系方式" confirm-type="send" @confirm="submitComment"/><button @tap="submitComment">发布</button></view></view>
      <view class="sticky-action"><AphroButton @tap="bookSame">{{ post.linkedServiceId ? '预约同款服务' : '查看化妆师' }}</AphroButton></view>
    </template>
    <EmptyState v-else :title="loading?'正在加载作品':'作品暂不可查看'" description="它可能正在审核或已经下架。" action="返回社区" @action="uniApi.switchTab({ url: '/pages/gallery/index' })" />
  </view>
</template>
<style scoped lang="scss">
.detail-page{padding-bottom:calc(160rpx + var(--aphro-safe-bottom))}.artwork{margin:0 -40rpx}.creator{min-height:132rpx;display:flex;align-items:center;gap:20rpx;border-bottom:1rpx solid var(--aphro-line)}.creator__avatar{width:76rpx;height:76rpx;display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--aphro-stone);color:var(--aphro-paper);font-family:serif}.creator__info{flex:1}.creator__name{font-family:"Songti SC",STSong,serif;font-size:29rpx}.creator__verified{margin-left:14rpx;color:var(--aphro-gold);font-size:20rpx}.creator__area{display:block;margin-top:5rpx;color:var(--aphro-muted);font-size:21rpx}.creator__arrow{color:var(--aphro-gold);font-family:serif;font-size:44rpx}.content{padding:40rpx 0 32rpx}.content__title{display:block;font-family:"Songti SC",STSong,serif;font-size:43rpx}.content__body{display:block;margin-top:20rpx;font-size:26rpx;line-height:1.8}.content__price{display:block;margin-top:22rpx;color:var(--aphro-gold);font-family:serif;font-size:30rpx}.tags{margin-top:22rpx;display:flex;flex-wrap:wrap;gap:12rpx 20rpx;color:var(--aphro-gold);font-size:23rpx}.content__area{display:block;margin-top:24rpx;color:var(--aphro-muted);font-size:22rpx}.actions{min-height:106rpx;display:flex;align-items:center;gap:10rpx;border-top:1rpx solid var(--aphro-line);border-bottom:1rpx solid var(--aphro-line)}.actions button{min-height:80rpx;margin:0;padding:0 16rpx;background:transparent;color:var(--aphro-muted);font-size:23rpx}.actions button text{margin-right:8rpx;font-size:32rpx}.actions button.active{color:var(--aphro-gold)}.actions__note{margin-left:auto;color:var(--aphro-muted);font-size:18rpx}.comments{padding:38rpx 0}.comments__title{font-family:"Songti SC",STSong,serif;font-size:31rpx}.comment{padding:24rpx 0;border-bottom:1rpx solid var(--aphro-line)}.comment__name{display:block;color:var(--aphro-gold);font-size:22rpx}.comment__body{display:block;margin-top:8rpx;font-size:25rpx}.comment-box{margin-top:28rpx;display:flex;gap:12rpx}.comment-box input{flex:1;min-height:88rpx;padding:0 22rpx;border:1rpx solid var(--aphro-line);border-radius:14rpx;background:var(--aphro-paper);font-size:24rpx}.comment-box button{width:120rpx;min-height:88rpx;margin:0;padding:0;border-radius:14rpx;background:var(--aphro-graphite);color:var(--aphro-paper);font-size:24rpx}
</style>

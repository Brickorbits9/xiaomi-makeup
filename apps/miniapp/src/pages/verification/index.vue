<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { CertificationStatus, UserRole, VerificationStatus } from '@aphro/contracts'
import AphroHeader from '@/components/AphroHeader.vue'
import AphroButton from '@/components/AphroButton.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAphroStore } from '@/stores/aphro'
import { verificationStatusLabel } from '@/utils/format'
import { ensureApiSession, getMyCertification, runtimeConfig, submitCertification, uploadImages } from '@/services/api'

const store = useAphroStore()
const uniApi = uni
const application = computed(() => store.verificationApplications.find((item) => item.userId === store.currentUser.id))
const apiStatus = ref<CertificationStatus | null>(null)
const apiRejectReason = ref('')
const submitting = ref(false)
const form = reactive({
  realName: '', serviceArea: application.value?.serviceArea ?? '广州大学城 · 小谷围岛', bio: application.value?.bio ?? '',
  skills: [...(application.value?.skills ?? [])], rightsConfirmed: application.value?.rightsConfirmed ?? false,
  avatarPaths: [] as string[], idCardPaths: [] as string[], certificatePaths: [] as string[], portfolioPaths: [] as string[],
})
const skillOptions = ['舞台', '写真', '角色还原', '日系', '古典', '发型', '假发', '多人妆造']
const visibleStatus = computed(() => runtimeConfig.isApi ? apiStatus.value : application.value?.status)
const statusText = computed(() => runtimeConfig.isApi
  ? ({ PENDING: '审核中', APPROVED: '审核通过', REJECTED: '审核失败' } as Record<string,string>)[apiStatus.value || ''] || '未提交'
  : application.value ? verificationStatusLabel[application.value.status] : '未提交')

onShow(async () => {
  if (!runtimeConfig.isApi) return
  try { const record = await getMyCertification(); apiStatus.value = record?.status ?? null; apiRejectReason.value = record?.rejectReason ?? ''; if (record) { form.realName = record.realName; form.bio = record.bio } }
  catch { /* 尚未登录时保持未提交状态 */ }
})

function toggleSkill(skill: string) { form.skills = form.skills.includes(skill) ? form.skills.filter((item) => item !== skill) : [...form.skills, skill] }
async function choose(target: 'avatarPaths' | 'idCardPaths' | 'certificatePaths' | 'portfolioPaths', max: number) {
  const result = await uni.chooseImage({ count: target === 'avatarPaths' ? 1 : Math.max(1, max - form[target].length), sizeType: ['compressed'], sourceType: ['album', 'camera'] })
  const paths = Array.isArray(result.tempFilePaths) ? result.tempFilePaths : [result.tempFilePaths]
  form[target] = target === 'avatarPaths' ? paths.slice(0, 1) : [...form[target], ...paths].slice(0, max)
}

async function submit() {
  if (!runtimeConfig.isApi) {
    try { store.submitVerification({ serviceArea: form.serviceArea, bio: form.bio, skills: [...form.skills], rightsConfirmed: form.rightsConfirmed }); uni.showToast({ title: '认证申请已提交', icon: 'success' }) }
    catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '提交失败', icon: 'none' }) }
    return
  }
  if (!form.realName.trim() || form.bio.trim().length < 20 || form.idCardPaths.length !== 2 || !form.certificatePaths.length || !form.portfolioPaths.length || !form.rightsConfirmed) {
    return uni.showToast({ title: '请完整填写资料并上传所需图片', icon: 'none' })
  }
  submitting.value = true
  uni.showLoading({ title: '正在安全上传' })
  try {
    await ensureApiSession()
    const avatar = form.avatarPaths.length ? (await uploadImages(form.avatarPaths))[0] : store.currentUser.avatar
    if (!avatar) throw new Error('请上传个人头像')
    const [idCardImages, certificateImages, portfolio] = await Promise.all([uploadImages(form.idCardPaths), uploadImages(form.certificatePaths), uploadImages(form.portfolioPaths)])
    const result = await submitCertification({ realName: form.realName.trim(), avatar, bio: `${form.bio.trim()}\n服务地区：${form.serviceArea}\n擅长：${form.skills.join('、')}`, idCardImages, certificateImages, portfolio })
    apiStatus.value = result.status
    uni.showToast({ title: '已提交人工审核', icon: 'success' })
  } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '提交失败', icon: 'none' }) }
  finally { uni.hideLoading(); submitting.value = false }
}
</script>

<template>
  <view class="page verification-page">
    <AphroHeader back title="化妆师认证" eyebrow="BECOME AN ARTIST" />
    <view class="verification-hero"><text class="eyebrow">APHRO VERIFIED ARTIST</text><text class="verification-hero__title">让作品成为可搜索、可预约的个人资产</text><text class="verification-hero__body">认证通过后，才可以发布作品与服务。</text></view>
    <view v-if="visibleStatus" class="status-panel"><StatusBadge :label="statusText" :tone="visibleStatus === VerificationStatus.APPROVED || visibleStatus === CertificationStatus.APPROVED ? 'success' : visibleStatus === VerificationStatus.REJECTED || visibleStatus === CertificationStatus.REJECTED ? 'risk' : 'gold'" /><text>{{ apiRejectReason || application?.reviewReason || '平台将人工核对身份材料、职业证明与代表作品。' }}</text></view>
    <template v-if="!visibleStatus || [VerificationStatus.DRAFT, VerificationStatus.NEED_MORE_INFO, VerificationStatus.REJECTED, CertificationStatus.REJECTED].includes(visibleStatus as never)">
      <view class="rules"><text class="rules__title">提交要求</text><view><text>01</text><text>身份证正反面共 2 张，仅管理员可查看</text></view><view><text>02</text><text>至少 1 张职业证明和 1 张拥有展示权的作品</text></view><view><text>03</text><text>资料会进入人工审核，拒绝后可修改重提</text></view></view>
      <text class="field-label">真实姓名 *</text><input v-model="form.realName" class="input" placeholder="用于身份审核，不公开展示" />
      <text class="field-label">个人头像 *</text><view class="upload-row"><image v-for="path in form.avatarPaths" :key="path" :src="path" mode="aspectFill"/><button v-if="!form.avatarPaths.length" @tap="choose('avatarPaths',1)">＋<text>选择头像</text></button></view>
      <text class="field-label">主要服务地区 *</text><input v-model="form.serviceArea" class="input" />
      <text class="field-label">个人简介 *</text><textarea v-model="form.bio" class="textarea" maxlength="300" placeholder="至少 20 字，说明擅长场景、工作方式与服务经验" />
      <text class="field-label">擅长标签 *</text><view class="chips"><button v-for="skill in skillOptions" :key="skill" class="chip" :class="{ 'chip--active': form.skills.includes(skill) }" @tap="toggleSkill(skill)">{{ skill }}</button></view>
      <template v-if="runtimeConfig.isApi"><text class="field-label">身份证照片（正反面）*</text><view class="upload-row"><image v-for="path in form.idCardPaths" :key="path" :src="path" mode="aspectFill"/><button v-if="form.idCardPaths.length<2" @tap="choose('idCardPaths',2)">＋<text>上传 {{form.idCardPaths.length+1}} / 2</text></button></view><text class="field-label">职业证明 *</text><view class="upload-row"><image v-for="path in form.certificatePaths" :key="path" :src="path" mode="aspectFill"/><button v-if="form.certificatePaths.length<5" @tap="choose('certificatePaths',5)">＋<text>上传证明</text></button></view><text class="field-label">代表作品 *</text><view class="upload-row"><image v-for="path in form.portfolioPaths" :key="path" :src="path" mode="aspectFill"/><button v-if="form.portfolioPaths.length<9" @tap="choose('portfolioPaths',9)">＋<text>上传作品</text></button></view></template>
      <view v-else class="representatives"><view v-for="index in 3" :key="index"><text>0{{ index }}</text><text>演示作品占位</text></view></view>
      <label class="agreement"><checkbox :checked="form.rightsConfirmed" color="#252421" @tap="form.rightsConfirmed = !form.rightsConfirmed" /><text>我确认资料真实，并拥有所提交作品的展示权，同意平台内容规则。</text></label>
      <view class="sticky-action"><AphroButton :disabled="submitting" @tap="submit">{{submitting?'提交中…':'提交人工审核'}}</AphroButton></view>
    </template>
    <view v-else-if="visibleStatus === VerificationStatus.PENDING || visibleStatus === CertificationStatus.PENDING" class="next-steps"><text>审核期间仍可作为普通用户浏览与举报内容。</text><text>审核通过后，账号会自动获得化妆师身份。</text></view>
    <view v-else class="next-steps"><text>认证已通过，可以进入工作室上传作品。</text><AphroButton v-if="!runtimeConfig.isApi" @tap="store.setActiveRole(UserRole.ARTIST); uniApi.navigateTo({ url: '/pages/studio/index' })">进入我的工作室</AphroButton></view>
  </view>
</template>

<style scoped lang="scss">
.verification-page{padding-bottom:calc(160rpx + var(--aphro-safe-bottom))}.verification-hero{margin:0 -40rpx;padding:50rpx 40rpx;background:var(--aphro-stone)}.verification-hero__title{display:block;max-width:600rpx;margin-top:14rpx;font-family:"Songti SC",STSong,serif;font-size:46rpx;line-height:1.35}.verification-hero__body{display:block;margin-top:17rpx;color:#625a52;font-size:24rpx}.status-panel{margin-top:28rpx;padding:24rpx;display:flex;align-items:center;gap:18rpx;border:1rpx solid var(--aphro-line);border-radius:14rpx;background:var(--aphro-paper)}.status-panel>text{flex:1;color:var(--aphro-muted);font-size:22rpx}.rules{margin:40rpx 0 12rpx;padding:28rpx;border-top:1rpx solid var(--aphro-line);border-bottom:1rpx solid var(--aphro-line)}.rules__title{display:block;margin-bottom:18rpx;font-family:"Songti SC",STSong,serif;font-size:31rpx}.rules view{min-height:74rpx;display:flex;align-items:center;gap:20rpx}.rules view text:first-child{color:var(--aphro-gold);font-family:serif}.rules view text:last-child{flex:1;color:var(--aphro-muted);font-size:22rpx}.upload-row{display:flex;flex-wrap:wrap;gap:14rpx}.upload-row image,.upload-row button{width:190rpx;height:190rpx;margin:0;border-radius:12rpx;background:var(--aphro-stone)}.upload-row button{display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--aphro-gold);font-size:34rpx}.upload-row button text{margin-top:8rpx;color:var(--aphro-muted);font-size:19rpx}.representatives{display:grid;grid-template-columns:repeat(3,1fr);gap:12rpx}.representatives view{height:180rpx;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:12rpx;background:var(--aphro-stone);color:#6a6158}.agreement{margin-top:32rpx;display:flex;align-items:flex-start;gap:14rpx;color:var(--aphro-muted);font-size:22rpx}.agreement checkbox{transform:scale(.82)}.next-steps{margin-top:50rpx;padding:34rpx;display:flex;flex-direction:column;gap:18rpx;border-left:4rpx solid var(--aphro-gold);background:rgba(181,154,106,.08);color:var(--aphro-muted);font-size:24rpx}
</style>

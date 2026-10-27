<script setup lang="ts">
import { computed, ref } from 'vue'
import appPackage from '../../../package.json'
import { onLoad, onShow } from '@dcloudio/uni-app'
import type { LegalConsentReceipt, LegalScene, LegalServiceStatus } from '@makeup-tool/contracts'
import { getLegalDocument } from '@makeup-tool/validation'
import { getLegalServiceStatus, listLocalLegalConsents, withdrawLegalConsent } from '@/services/api'
import { useMakeupToolStore } from '@/stores/makeupTool'
import { isRegistered } from '@/utils/authAccess'
import { captureAccountDraftSession, useAccountDraftReset } from '@/utils/accountDraft'
import { navigate } from '@/utils/navigation'
import MakeupToolHeader from '@/components/MakeupToolHeader.vue'
import PageIntro from '@/components/PageIntro.vue'
import XiamiIcon from '@/components/XiamiIcon.vue'

function openCampus() { uni.navigateTo({ url: '/pages/campus/index' }) }
const store = useMakeupToolStore()
const type = ref('about')
const legalScene = ref<LegalScene>()
const selectedDocument = computed(() => legalScene.value ? getLegalDocument(legalScene.value) : undefined)
const status = ref<LegalServiceStatus>()
const statusError = ref('')
const receipts = ref<LegalConsentReceipt[]>([])
const withdrawalId = ref('')
const recordNotice = ref('')
const scenes: LegalScene[] = ['FACE_LOCAL_ANALYSIS', 'STYLE_AI_SUMMARY', 'BOOKING_SERVICE']
function readRecords()
{
  try { receipts.value = isRegistered() ? listLocalLegalConsents() : [] }
  catch { receipts.value = [] }
}
useAccountDraftReset(() => store.account, () =>
{
  withdrawalId.value = ''
  recordNotice.value = ''
  readRecords()
})
onShow(readRecords)
async function loadLegalStatus()
{
  statusError.value = ''
  try { status.value = await getLegalServiceStatus() }
  catch (cause)
  {
    status.value = undefined
    statusError.value = cause instanceof Error ? cause.message : '公示信息暂未加载，请重试。'
  }
}
function openLegalDocument(scene: LegalScene)
{
  navigate('/pages/legal/index', { scene })
}
async function withdrawReceipt(id: string)
{
  if (withdrawalId.value) return
  const isCurrent = captureAccountDraftSession(store)
  withdrawalId.value = id
  recordNotice.value = ''
  try
  {
    await withdrawLegalConsent(id)
    if (isCurrent())
    {
      readRecords()
      recordNotice.value = '已记录撤回；后续对应处理将停止，已发生的必要记录依法保留。'
    }
  }
  catch (cause)
  {
    if (isCurrent()) recordNotice.value = cause instanceof Error ? cause.message : '撤回记录暂未更新，请重试。'
  }
  finally
  {
    if (isCurrent()) withdrawalId.value = ''
  }
}
const openSections = ref<string[]>([])
function toggleSection(title: string) { openSections.value = openSections.value.includes(title) ? openSections.value.filter((item) => item !== title) : [...openSections.value, title] }
function sectionIcon(title: string) {
  const icons: Record<string, string> = { '游客数据': 'image', '需求整理': 'sparkle', 'AI 调用额度': 'clock', '举报与反馈': 'help', '账户与绑定': 'user', '个人资料': 'edit', '预约记录': 'calendar', '私有客户档案': 'users', '预约提醒': 'bell', '联系方式': 'phone', '内容与账户治理': 'shield', '运营主体': 'briefcase', '产品定位': 'brush', '需求匹配': 'sparkle', '预约闭环': 'calendar', '服务边界': 'shield', '试点范围': 'location', '演示数据': 'image' }
  return icons[title] || 'shield'
}
onLoad((query) =>
{
  type.value = String(query?.type || 'about')
  const requested = String(query?.scene || '') as LegalScene
  legalScene.value = scenes.includes(requested) ? requested : undefined
  void loadLegalStatus()
})
const content = computed<{ title: string; sections: [string, string][] }>(() => type.value === 'privacy' ? {
  title: '隐私说明', sections: [
    ['服务年龄与独立同意', '服务仅向已满18周岁的用户开放。年龄为用户本人声明，不代表平台完成实名年龄核验。注册时的隐私确认不替代自拍本机面部分析、远程AI处理和预约服务的逐场景单独同意；每次对应弹窗的年龄、协议及数据处理三项均默认不勾选。拒绝后可返回浏览，拒绝自拍或远程AI后仍可自主填写或使用本地规则。'],
    ['游客数据', '未注册时可浏览首页、发现和公开页面；搜索筛选、需求匹配、收藏、联络、预约、反馈等功能需先选择消费者或化妆师客户端并验证本人邮箱或手机号。不申请位置权限。旧设备收藏继续保留，登录后须确认属于本人再导入当前云账户；正式网页收藏按账户保存并跨设备共享。匹配反馈按当前账户保存在设备，可在登录后的需求匹配页面清除。'],
    ['需求整理', '默认使用本地规则整理需求。只有你单独确认远程AI协议并成功记录、且已公示AI处理信息时，才会将需求文字及地区、风格和场景选项发送到服务端并由 DeepSeek 处理，不发送你的收藏、匹配反馈或微信身份。请勿输入手机号、身份证、精确住址、银行卡等隐私信息，并核对返回的需求卡。'],
    ['自拍妆造建议', '仅在你逐项确认本机面部分析协议、单独同意敏感个人信息处理且成功记录后使用相机。微信端用 VisionKit、网页端用本地 MediaPipe 分析可见轮廓和五官比例；不做身份识别，不判断种族、年龄、性别、情绪或健康，不进行外貌评分。自拍和关键点只在本机临时处理，不上传、不加入个人资料或客户档案；清除、重新开始或离开页面时释放。肤感由你自述，自拍不能确定肤质或真实肤色冷暖。可以调整特征或完全自主填写，页面会明确来源。'],
    ['妆造 AI 授权', '自拍妆造与需求整理默认使用本地规则。你单独确认远程AI协议且成功记录后，才会将粗粒度特征选项、偏好文字、场景及自述肤感交给服务端和 DeepSeek；不发送自拍、原始关键点、微信身份或预约资料。不保存本次自拍建议为历史档案。请勿输入隐私信息；建议供妆造沟通参考，不自动预约，也不保证效果，AI 失败会明确改为本地规则。'],
    ['AI 调用额度', '启用 AI 时，为限制调用费用，服务端记录当日调用次数及业务账户标识的哈希值。不在额度记录保存需求正文、自拍或联系方式，不把账户标识发送给 DeepSeek。额度按 UTC 日期计算，达到限额后仍可使用本地规则。'],
    ['举报与反馈', '举报说明及反馈对象在 cloud 或 api 模式提交给运营方，用于查看和处理问题；demo 模式只在本机保存演示反馈。请不要在自由文字中填写敏感信息。匹配偏好反馈不会自动用于模型训练，也不代表全站统计。'],
    ['账户与绑定', '登录时先选择消费者或化妆师客户端。网页版默认通过腾讯云 CloudBase 身份服务发送邮箱验证码，验证成功后创建业务账户；邮箱已验证即可使用预约、发布和工作区，不强制绑定手机号。手机验证码入口在短信服务开通后可用，未开通时明确提示；小程序保留微信登录与微信手机号验证。使用原小程序中已验证的同一手机号登录网页，服务端会核对原账户并保留资料、收藏和预约；无法自动匹配时需运营方核对，不根据用户输入自行合并账户。单独输入号码不能完成认证或获得管理权限，管理身份由服务端已验证手机号与私有名单，或已验证邮箱对应的可信身份 UID 私有名单决定，输入邮箱或号码不能授予权限。平台保存身份关联标识、已验证邮箱、绑定状态和必要联络信息；浏览器保存可信会话用于维持登录。已登录邮箱账户可在短信开通后绑定本人手机号，已绑定账户可验证新的本人手机号换绑，保留原业务账户、资料、收藏与预约；新号码已属于其他账户时拒绝换绑，管理权限按新验证号码重新核验。退出清除本机登录会话和当前私有视图，云端预约与资料仍保留。本机演示使用虚拟身份，不发送邮件或短信。'],
    ['个人资料', '个人资料需要本人选择男或女，性别用于同性优先匹配及预约范围校验，不从自拍、姓名或头像推断，不发送给 DeepSeek。消费者性别不作为公开主页信息展示，仅在本人资料、必要的预约双方和运营处理范围内使用；化妆师性别及服务范围随经审核的服务资料展示。旧账户保留浏览和历史记录，新预约或接约前须补齐。你可在“我的”中主动设置昵称、头像和个人简介，也可选择内置头像。演示模式保存在当前设备，真实模式保存在你的账户中，昵称、头像和简介当前只供本人查看与编辑，不自动公开为社区主页，不发送给 DeepSeek。个人资料与化妆师经审核的服务主页分开；请只上传自己有权使用的图片。'],
    ['预约记录', '经你确认的场景、风格、预算和日期会随预约保存，参考服务费和费率版本仅用于核对，不代表支付。预约包含双方账户标识、服务项目、消费者称呼及已验证联络邮箱或联系电话、时间、人数、约定地点、准备备注和处理状态。预约详情仅授权双方及必要的运营处理流程可访问，不在公开作品中展示。请勿在备注填写证件、银行卡、病史等敏感资料。'],
    ['私有客户档案', '化妆师须获得客户授权后建立档案，内容限于客户认可的称呼、联络方式、风格偏好和妆前准备。预约建档授权默认关闭，由消费者自愿选择；档案与原有公开作品分开保存，仅对应化妆师管理。客户可通过公开联络方式要求化妆师更新或删除档案，化妆师工作台提供删除操作。'],
    ['预约提醒', '应用内通知随预约处理生成，临近提示在查看工作台和日历时显示。网页端可主动下载已确认预约的日历文件，包含服务、时间、化妆师和约定地点，不包含电话、私人备注或客户档案；需要你在设备日历确认导入，由设备发送提醒。改期或取消后请同步更新设备日历。微信订阅消息仍需在小程序内对具体预约主动授权且配置有效模板，演示模式不发送微信消息。'],
    ['访问统计', '正式云模式记录必要的访问、注册、活跃、来源分类、联系点击和预约状态转化，用于了解服务使用情况。统计仅使用服务端身份生成的不可逆账户或访客标识，以及白名单页面名称和来源分类；不记录完整访问链接、自拍原图、面部关键点、联系方式、偏好正文或私有客户档案。来源参数只保留已约定的渠道分类。演示数据不进入线上统计，统计失败不影响服务操作。'],
    ['联系方式', '微信号和电话仅在发布者主动勾选、确认本人授权且资料审核通过后公开；发布者可关闭展示。'],
    ['内容与账户治理', '管理团队查看举报、待审资料和公开内容，记录人工处理原因。文字关键词仅作风险线索，可能误报或漏报。经授权的公开微信联络属于产品流程，任意外站引流另行人工核查；停用和移除内容保留必要审核记录。'],
    ['运营与数据处理信息', '运营主体与联系渠道以本页从服务端读取的实际公示为准。正式功能在主体和联系渠道未公示、协议记录服务不可用时保持关闭；远程AI还需公示处理方、联系渠道及中国境内处理区域。本机演示记录只按当前设备与演示账户隔离，不形成服务器签约记录，也不发送远程AI请求。'],
    ['授权记录与撤回', '对应功能必须先成功记录当前协议版本、内容标识、本人18周岁声明及单独数据处理同意，才会启动。自拍页与需求整理页提供本次授权撤回入口；下方可查看当前设备记住的本账户记录并申请撤回。撤回后停止相应后续处理，依法需要保留的已发生记录不因此删除；清理浏览器或更换设备后，本机列表可能不完整，请通过已公示联系渠道申请查询、更正或删除。'],
  ],
} : {
  title: '关于小咪约妆', sections: [
    ['使用范围', '仅向已满18周岁的消费者与化妆师开放。年龄由用户声明，不表示已实名核验。正式运营主体、联系及AI处理信息尚未完成公示时，对应功能不开放；本机演示不形成正式预约或服务器签约记录。'],
    ['产品定位', '校园内妆造预约服务一站式平台，当前开放中山大学（珠海校区）与华南师范大学（广州大学城校区）。连接消费者、化妆师与管理团队：消费者浏览作品、通过公开微信联络后回来预约；化妆师展示作品、管理档期与授权客户档案；管理团队审核内容、治理账户并协调活动资源。'],
    ['需求匹配', '规则或可选 DeepSeek 整理需求后，依据公开作品和服务条件给出候选及待确认事项。修改需求会实时调整候选；当前设备反馈用于本地偏好调整。参考价格与服务内容仍需双方确认，AI 不决定预约结果，也不会自动训练模型。'],
    ['自拍找妆造', '主动自拍后在本机提取可见面部比例，再结合关键词、一段偏好和自述肤感生成风格建议。你可核对并调整特征，选择本地规则或主动授权 AI。建议衔接公开作品与化妆师浏览，保留微信沟通后回来预约的流程。'],
    ['预约闭环', '预约申请与已确认安排会占用对应时段，申请需由化妆师接受。双方可按规则取消，完成服务后由化妆师标记完成。参考报价是服务资料快照，最终费用以双方协商为准。'],
    ['服务费', '不收入驻费、月费或工具使用门槛费。按同一笔双方确认的妆造服务基价，消费者和化妆师各承担5%服务费。例如服务基价200元，消费者应付210元，化妆师结算190元，平台两边服务费合计20元。当前页面仅展示参考价估算，尚未开通在线支付、实际收取或分账；最终费用须双方确认。'],
    ['服务边界', '小程序提供预约时间管理，不提供站内私聊、在线收款、支付退款或交易担保。具体服务、费用和取消约定由双方在微信协商。活动资源分配属于邀请与计划，不自动接受预约或锁定档期；广告明确标注赞助方。'],
    ['试点范围', '当前开放中山大学（珠海校区）和华南师范大学（广州大学城校区）；中山大学（广州校区南校园）、中山大学（广州校区北校园）、中山大学（深圳校区）暂未开放。地区按上述顺序展示，暂未开放的地区不可选，后续根据实际服务准备情况调整。校区用于服务与推广范围，不代表已经完成校内身份认证或学校官方合作；不使用精确定位和距离计算。'],
    ['性别与接约范围', '个人资料男 / 女由本人填写；同性化妆师优先推荐，跨性别预约只允许明确选择服务所有消费者的化妆师。仅同性服务按双方最新自填资料校验，发起与接受新预约均须资料完整；匹配结果不是身份验证或安全保证。'],
    ['透明化妆间', '计划联系学校及相关老师，探索在中山大学科技园筹备兼具办公和妆造功能的工作室，并免费向平台用户提供妆造场所。目前尚未确认租约、地址或开放时间，不接受场地预约。透明指服务、用品与规则公开，不代表公开拍摄或直播。'],
    ['品牌合作', '未来探索线上明确标识的广告、线下品牌展示与自愿小样试用。目前没有已确认的合作品牌或供应，自拍与客户档案不用于推广。'],
    ['演示数据', '界面中的演示化妆师、演示作品和联系方式均用于功能验收，不代表真实用户、评价或订单。'],
  ],
})
</script>
<template>
  <view class="page legal-page">
    <MakeupToolHeader back :title="selectedDocument?.title || content.title" />
    <PageIntro :kicker="selectedDocument ? 'SERVICE AGREEMENT' : type === 'privacy' ? 'PRIVACY NOTE' : 'ABOUT XIAMI'" :title="selectedDocument?.title || content.title" :icon="selectedDocument || type === 'privacy' ? 'shield' : 'brush'" />
    <view v-if="selectedDocument" class="agreement-document"><text class="agreement-summary">{{ selectedDocument.summary }}</text><view v-for="section in selectedDocument.sections" :key="section.title" class="agreement-section" :class="{ 'agreement-section--important': section.important }"><text role="heading" aria-level="2">{{ section.title }}</text><text v-for="paragraph in section.paragraphs" :key="paragraph">{{ paragraph }}</text></view><text class="updated">协议版本 {{ selectedDocument.version }}</text><text class="updated">阅读不会自动产生同意。请回到对应功能逐项确认，或拒绝并返回浏览。</text></view>
    <view v-if="!selectedDocument" class="document">
      <view v-for="section in content.sections" :key="section[0]" class="document-section">
        <button class="document-section__toggle" :aria-expanded="openSections.includes(section[0])" @tap="toggleSection(section[0])"><XiamiIcon :name="sectionIcon(section[0])" :size="24" /><text>{{ section[0] }}</text><XiamiIcon :name="openSections.includes(section[0]) ? 'chevron-down' : 'chevron-right'" tone="muted" :size="18" /></button>
        <text v-if="openSections.includes(section[0])" class="document-section__body">{{ section[1] }}</text>
      </view>
      <button class="document-section__toggle" @tap="openCampus"><XiamiIcon name="location" :size="24" /><text>校园约妆与透明化妆间计划</text><XiamiIcon name="chevron-right" :size="18" /></button>
      <text class="updated">应用版本 v{{ appPackage.version }} · 2026-10-27</text>
    </view>
    <view class="legal-published surface"><text role="heading" aria-level="2">运营与处理信息</text><text v-if="status?.recordMode === 'device-demo'">当前为本机演示，运营主体与联系渠道尚未正式公示；记录不形成服务器签约记录。</text><template v-else><text>运营主体：{{ status?.operatorName || '尚未公示，正式功能未开放' }}</text><text>联系渠道：{{ status?.contact || '尚未公示' }}</text><text>AI处理方：{{ status?.aiProviderName || '尚未公示' }}</text><text>AI联系渠道：{{ status?.aiProviderContact || '尚未公示' }}</text><text>AI数据处理区域：{{ status?.aiDataRegion === 'CN' ? '中国境内' : '尚未公示' }}</text></template></view>
    <view v-if="statusError" class="legal-published"><text role="alert">{{ statusError }}</text><button class="legal-status-retry" @tap="loadLegalStatus">重新加载公示信息</button></view>
    <view class="agreement-links"><button v-for="scene in scenes" :key="scene" @tap="openLegalDocument(scene)">{{ getLegalDocument(scene).title }}<XiamiIcon name="chevron-right" :size="18" /></button></view>
    <view v-if="isRegistered()" class="legal-records"><text role="heading" aria-level="2">本设备记住的本人授权记录</text><text class="updated">此列表可能不完整，不代替服务端完整记录。年龄确认是本人声明。</text><text v-if="!receipts.length" class="updated">当前设备暂无本账户记录。</text><view v-for="receipt in receipts" :key="receipt.id" class="legal-record"><text>{{ getLegalDocument(receipt.scene).title }}</text><text>{{ receipt.acceptedAt }} · {{ receipt.version }} · {{ receipt.recordMode === 'device-demo' ? '本机演示' : '服务器记录' }}</text><text>{{ receipt.withdrawnAt ? '已撤回' : receipt.bookingId ? '已用于预约' : '已记录本人声明与单独同意' }}</text><button v-if="!receipt.withdrawnAt" :disabled="Boolean(withdrawalId)" @tap="withdrawReceipt(receipt.id)">{{ withdrawalId === receipt.id ? '正在记录撤回' : '撤回后续处理授权' }}</button></view><text v-if="recordNotice" class="updated" role="status">{{ recordNotice }}</text></view>
  </view>
</template>
<style scoped lang="scss">
.agreement-summary { display: block; margin-bottom: 24rpx; font-size: 15px; line-height: 1.8; }
.agreement-section { margin: 24rpx 0; padding: 24rpx 0; border-bottom: 1px solid var(--makeup-border); }
.agreement-section > text { display: block; margin: 12rpx 0; font-size: 14px; line-height: 1.85; }
.agreement-section > text:first-child { font-size: 17px; font-weight: 700; }
.agreement-section--important { padding: 24rpx; border-radius: 12px; background: var(--makeup-soft); }
.legal-published { display: flex; flex-direction: column; gap: 12rpx; margin-top: 32rpx; padding: 24rpx; font-size: 13px; line-height: 1.8; }
.agreement-links { margin-top: 24rpx; border-top: 1px solid var(--makeup-border); }
.agreement-links > button { width: 100%; min-height: 52px; margin: 0; padding: 20rpx 0; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; background: transparent; color: var(--makeup-primary); text-align: left; font-size: 14px; line-height: 1.6; }
.legal-records { margin-top: 32rpx; }
.legal-record { display: flex; flex-direction: column; gap: 8rpx; margin-top: 20rpx; padding: 20rpx; border: 1px solid var(--makeup-border); border-radius: 12px; font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
.legal-record > text:first-child { font-size: 14px; font-weight: 600; }
.legal-record > button { min-height: 44px; margin: 0; padding: 12rpx 0; background: transparent; color: var(--makeup-primary); font-size: 13px; text-align: left; }
.legal-status-retry { min-height: 44px; margin: 0; padding: 8px 0; background: transparent; color: var(--makeup-primary); font-size: 14px; }

.document { border-top: 1px solid var(--makeup-border); }
.document-section { border-bottom: 1px solid var(--makeup-border); }
.document-section__toggle { width: 100%; min-height: 76px !important; margin: 0; padding: 24rpx 0; display: flex; align-items: center; gap: 24rpx; background: transparent; color: var(--makeup-text); text-align: left; line-height: 1.5; }
.document-section__toggle > text { flex: 1; min-width: 0; font-size: 16px; font-weight: 600; }
.document-section__body { display: block; padding: 0 0 28rpx; color: var(--makeup-secondary); font-size: 15px; line-height: 1.85; }
.updated { display: block; margin-top: 28rpx; color: var(--makeup-secondary); font-size: 12px; }
</style>

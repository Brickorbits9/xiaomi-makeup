import { FeedbackReason, FeedbackStatus, ReviewStatus, type AppConfig, type ArtistProfile, type FeedbackReport, type Work } from '@makeup-tool/contracts'
import { CAMPUS_AREAS, CAMPUS_SUPPORT_NOTICE } from '@makeup-tool/validation'

const createdAt = '2026-08-04T08:00:00.000Z'
const imageEveryday = '/static/demo/everyday-peach.jpg'
const imageBridal = '/static/demo/bridal-glow.jpg'
const imageStage = '/static/demo/stage-coral.jpg'
const imageCharacter = '/static/demo/character-rose.jpg'

export const demoConfig: AppConfig = {
  id: 'main',
  defaultAreaId: 'sysu-zhuhai',
  areas: CAMPUS_AREAS.map(area => ({ ...area })),
  styleTags: ['日常妆', '约会妆', '新娘妆', '舞台妆', '写真妆', '角色妆'],
  sceneTags: ['日常', '毕业照', '舞台演出', '写真拍摄', '婚礼', '角色扮演'],
  priceRanges: [
    { id: 'all', label: '不限' },
    { id: 'under-300', label: '¥300 以下', max: 300 },
    { id: '300-600', label: '¥300–600', min: 300, max: 600 },
    { id: 'over-600', label: '¥600 以上', min: 600 },
  ],
  supportNotice: CAMPUS_SUPPORT_NOTICE,
  updatedAt: createdAt,
}

const demoScheduleParameters: Record<string, { durationMinutes: number; maxPeople: number }> =
{
  'peach-daily': { durationMinutes: 60, maxPeople: 3 },
  'stage-group': { durationMinutes: 45, maxPeople: 8 },
}

function service(id: string, name: string, referencePrice: number, description: string, priceUnit = '次')
{
  const parameters = demoScheduleParameters[id]
  return {
    id, name, referencePrice, priceUnit,
    description: parameters ? `${description}。演示参数：每人${parameters.durationMinutes}分钟，最多${parameters.maxPeople}人，模拟数据不代表真实接约能力。` : description,
    ...(parameters ?? {}),
  }
}

// Fictional demo self-reports; never backfill real or previously cached users.
export const demoArtists: ArtistProfile[] = [
  {
    id: 'artist-peach', gender: 'female', serviceGenderScope: 'same_gender', userId: 'user-peach', displayName: '桃子妆造（演示）', avatar: imageEveryday,
    bio: '偏爱清透底妆和自然色彩，主要服务中山大学珠海校区日常、毕业照与轻写真场景。',
    areaIds: ['sysu-zhuhai'], styles: ['日常妆', '约会妆', '写真妆'], scenes: ['日常', '毕业照', '写真拍摄'], referencePrice: 268, rating: 4.9,
    services: [service('peach-daily', '清透日常妆', 268, '基础妆面与简洁发型'), service('peach-photo', '校园写真妆', 398, '妆面、发型与拍摄补妆建议')],
    serviceNotes: '参考价格会因时间、发型复杂度和同行人数调整，请先微信沟通确认。',
    contacts: { wechatId: 'demo_peach_makeup', phone: '', showWechat: true, showPhone: false, contactConsentAt: createdAt, contactUpdatedAt: createdAt },
    status: ReviewStatus.APPROVED, disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
  {
    id: 'artist-bridal', gender: 'female', serviceGenderScope: 'all', userId: 'user-bridal', displayName: '小禾造型（演示）', avatar: imageBridal,
    bio: '专注温柔新娘妆与正式活动妆，重视肤质呈现、轮廓平衡和整体造型的耐看度。',
    areaIds: ['sysu-zhuhai'], styles: ['新娘妆', '写真妆'], scenes: ['婚礼', '写真拍摄'], referencePrice: 680, rating: 4.8,
    services: [service('bridal-trial', '新娘试妆', 680, '单次妆面与造型沟通'), service('bridal-day', '婚礼跟妆', 1680, '演示服务，具体内容请联系确认')],
    serviceNotes: '先沟通交通与跟妆时长，再回来提交预约，由化妆师接受后确认档期。',
    contacts: { wechatId: '', phone: '13800000002', showWechat: false, showPhone: true, contactConsentAt: createdAt, contactUpdatedAt: createdAt },
    status: ReviewStatus.APPROVED, disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
  {
    id: 'artist-stage', gender: 'male', serviceGenderScope: 'all', userId: 'user-stage', displayName: '橘光舞台妆（演示）', avatar: imageStage,
    bio: '擅长远距离仍有辨识度的舞台妆、社团演出妆和色彩创意妆，强调镜头与灯光适配。',
    areaIds: ['sysu-zhuhai'], styles: ['舞台妆', '写真妆'], scenes: ['舞台演出', '写真拍摄'], referencePrice: 360, rating: 4.7,
    services: [service('stage-single', '单人舞台妆', 360, '舞台妆面与基础发型'), service('stage-group', '演出团体妆', 280, '每人参考价，人数需另行确认', '人')],
    serviceNotes: '当前未公开联系方式；可稍后查看发布者是否更新。',
    contacts: { wechatId: 'not_public_demo', phone: '13800000003', showWechat: false, showPhone: false, contactUpdatedAt: createdAt },
    status: ReviewStatus.APPROVED, disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
  {
    id: 'artist-character', gender: 'male', serviceGenderScope: 'same_gender', userId: 'user-character', displayName: '雾玫角色妆（演示）', avatar: imageCharacter,
    bio: '提供原创角色妆、主题写真妆与轻舞台造型，支持根据服装配色讨论妆面方向。',
    areaIds: ['sysu-zhuhai'], styles: ['角色妆', '写真妆'], scenes: ['角色扮演', '写真拍摄'], referencePrice: 420, rating: 4.8,
    services: [service('character-basic', '原创角色妆', 420, '不复刻受版权保护的具体角色'), service('character-photo', '主题写真造型', 560, '妆面与完整发型')],
    serviceNotes: '不接受侵犯他人作品权利的展示需求。',
    contacts: { wechatId: 'demo_rose_makeup', phone: '13800000004', showWechat: true, showPhone: true, contactConsentAt: createdAt, contactUpdatedAt: createdAt },
    status: ReviewStatus.APPROVED, disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
  {
    id: 'artist-pending', gender: 'female', serviceGenderScope: 'same_gender', userId: 'user-pending', displayName: '待审核发布者（演示）', avatar: imageEveryday,
    bio: '这是一条待审核资料，仅在发布者与管理员页面出现，不应进入游客公开目录。',
    areaIds: ['sysu-zhuhai'], styles: ['日常妆'], scenes: ['日常'], referencePrice: 299,
    services: [service('pending-service', '日常妆', 299, '待审核演示服务')], serviceNotes: '',
    contacts: { wechatId: 'pending_not_public', phone: '', showWechat: true, showPhone: false, contactConsentAt: createdAt, contactUpdatedAt: createdAt },
    status: ReviewStatus.PENDING, disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
  {
    id: 'artist-rejected', gender: 'male', serviceGenderScope: 'same_gender', userId: 'user-rejected', displayName: '驳回资料（演示）', avatar: imageStage,
    bio: '这是一条被驳回的演示资料，不应进入游客公开目录。', areaIds: ['sysu-zhuhai'], styles: ['舞台妆'], scenes: ['舞台演出'], referencePrice: 300,
    services: [service('rejected-service', '舞台妆', 300, '驳回演示服务')], serviceNotes: '',
    contacts: { wechatId: '', phone: '', showWechat: false, showPhone: false }, status: ReviewStatus.REJECTED, rejectReason: '请补充更清晰的头像和服务说明。',
    disabled: false, isDemo: true, createdAt, updatedAt: createdAt,
  },
]

const work = (id: string, artistId: string, image: string, title: string, style: string, scene: string, areaId: string, referencePrice: number, tags: string[], favoriteCount = 0): Work => ({
  id, artistId, image, title, description: `${title}为演示作品，用于验证浏览、筛选与详情展示。`, tags, style, scene, areaId, referencePrice,
  favoriteCount, status: ReviewStatus.APPROVED, rightsConfirmed: true, isDemo: true, createdAt, updatedAt: createdAt,
})

export const demoWorks: Work[] = [
  work('work-01', 'artist-peach', imageEveryday, '清透桃色日常妆', '日常妆', '日常', 'sysu-zhuhai', 268, ['清透', '自然'], 26),
  work('work-02', 'artist-peach', imageEveryday, '毕业照柔光妆', '写真妆', '毕业照', 'sysu-zhuhai', 398, ['毕业照', '柔光']),
  work('work-03', 'artist-peach', imageEveryday, '晴日约会奶油肌', '约会妆', '写真拍摄', 'sysu-zhuhai', 398, ['奶油肌', '约会'], 18),
  work('work-04', 'artist-bridal', imageBridal, '温柔光感新娘妆', '新娘妆', '婚礼', 'sysu-zhuhai', 1680, ['新娘', '光感'], 31),
  work('work-05', 'artist-bridal', imageBridal, '试妆自然眉眼', '新娘妆', '婚礼', 'sysu-zhuhai', 680, ['试妆', '自然']),
  work('work-06', 'artist-bridal', imageBridal, '正式活动低盘发', '写真妆', '写真拍摄', 'sysu-zhuhai', 760, ['盘发', '正式']),
  work('work-07', 'artist-stage', imageStage, '珊瑚色舞台眼线', '舞台妆', '舞台演出', 'sysu-zhuhai', 360, ['舞台', '色彩'], 14),
  work('work-08', 'artist-stage', imageStage, '社团演出高辨识妆', '舞台妆', '舞台演出', 'sysu-zhuhai', 320, ['演出', '镜头感']),
  work('work-09', 'artist-stage', imageStage, '创意写真暖色妆', '写真妆', '写真拍摄', 'sysu-zhuhai', 420, ['创意', '暖色']),
  work('work-10', 'artist-character', imageCharacter, '雾玫原创角色妆', '角色妆', '角色扮演', 'sysu-zhuhai', 420, ['原创', '雾玫']),
  work('work-11', 'artist-character', imageCharacter, '冷调主题写真妆', '写真妆', '写真拍摄', 'sysu-zhuhai', 560, ['冷调', '主题']),
  work('work-12', 'artist-character', imageCharacter, '轻舞台角色造型', '角色妆', '舞台演出', 'sysu-zhuhai', 620, ['角色', '造型']),
  { ...work('work-pending', 'artist-pending', imageEveryday, '待审核作品', '日常妆', '日常', 'sysu-zhuhai', 299, ['待审核']), status: ReviewStatus.PENDING },
  { ...work('work-rejected', 'artist-rejected', imageStage, '驳回作品', '舞台妆', '舞台演出', 'sysu-zhuhai', 300, ['驳回']), status: ReviewStatus.REJECTED, rejectReason: '作品说明不足。' },
]

export const demoReports: FeedbackReport[] = [{
  id: 'report-demo-1', targetType: 'WORK', targetId: 'work-08', reason: FeedbackReason.FALSE_INFORMATION,
  description: '演示举报：请核对服务说明。', status: FeedbackStatus.PENDING, createdAt, updatedAt: createdAt,
}]

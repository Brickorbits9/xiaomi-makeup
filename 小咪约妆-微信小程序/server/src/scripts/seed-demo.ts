import { CAMPUS_AREAS, CAMPUS_SUPPORT_NOTICE } from '@makeup-tool/validation'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { env } from '../config/env.js'
import { AppConfigModel, ArtistProfileModel, FeedbackReportModel, UserModel, WorkModel } from '../models/index.js'

const now = new Date('2026-08-04T08:00:00.000Z')
const base = `${env.PUBLIC_BASE_URL}/demo-assets`
const images = [`${base}/everyday-peach.jpg`, `${base}/bridal-glow.jpg`, `${base}/stage-coral.jpg`, `${base}/character-rose.jpg`]
const areas = CAMPUS_AREAS.map(area => ({ ...area }))
const styles = ['日常妆', '约会妆', '新娘妆', '舞台妆', '写真妆', '角色妆']
const scenes = ['日常', '毕业照', '舞台演出', '写真拍摄', '婚礼', '角色扮演']
// Explicit fictional demo self-reports, independent of names and images.
const profiles = [
  { key: 'peach', gender: 'female', serviceGenderScope: 'same_gender', name: '桃子妆造（演示）', image: 0, areaIds: ['sysu-zhuhai'], styles: ['日常妆', '约会妆', '写真妆'], scenes: ['日常', '毕业照'], price: 268, rating: 4.9, wechatId: 'demo_peach_makeup', phone: '', showWechat: true, showPhone: false, status: 'APPROVED' },
  { key: 'bridal', gender: 'female', serviceGenderScope: 'all', name: '小禾造型（演示）', image: 1, areaIds: ['sysu-zhuhai'], styles: ['新娘妆'], scenes: ['婚礼'], price: 680, rating: 4.8, wechatId: '', phone: '13800000002', showWechat: false, showPhone: true, status: 'APPROVED' },
  { key: 'stage', gender: 'male', serviceGenderScope: 'all', name: '橘光舞台妆（演示）', image: 2, areaIds: ['sysu-zhuhai'], styles: ['舞台妆'], scenes: ['舞台演出'], price: 360, rating: 4.7, wechatId: 'not_public_demo', phone: '13800000003', showWechat: false, showPhone: false, status: 'APPROVED' },
  { key: 'character', gender: 'male', serviceGenderScope: 'same_gender', name: '雾玫角色妆（演示）', image: 3, areaIds: ['sysu-zhuhai'], styles: ['角色妆', '写真妆'], scenes: ['角色扮演', '写真拍摄'], price: 420, rating: 4.8, wechatId: 'demo_rose_makeup', phone: '13800000004', showWechat: true, showPhone: true, status: 'APPROVED' },
  { key: 'pending', gender: 'female', serviceGenderScope: 'same_gender', name: '待审核发布者（演示）', image: 0, areaIds: ['sysu-zhuhai'], styles: ['日常妆'], scenes: ['日常'], price: 299, wechatId: 'pending_not_public', phone: '', showWechat: true, showPhone: false, status: 'PENDING' },
  { key: 'rejected', gender: 'male', serviceGenderScope: 'same_gender', name: '驳回资料（演示）', image: 2, areaIds: ['sysu-zhuhai'], styles: ['舞台妆'], scenes: ['舞台演出'], price: 300, wechatId: '', phone: '', showWechat: false, showPhone: false, status: 'REJECTED' },
] as const

await connectDatabase()
try {
  await AppConfigModel.findOneAndUpdate({ key: 'main' }, { $set: { defaultAreaId: 'sysu-zhuhai', areas, styleTags: styles, sceneTags: scenes, priceRanges: [{ id: 'all', label: '不限' }, { id: 'under-300', label: '¥300 以下', max: 300 }, { id: '300-600', label: '¥300–600', min: 300, max: 600 }, { id: 'over-600', label: '¥600 以上', min: 600 }], supportNotice: CAMPUS_SUPPORT_NOTICE } }, { upsert: true, new: true })
  const ids = new Map<string, string>()
  for (const item of profiles) {
    const user = await UserModel.findOneAndUpdate({ openid: `demo-publisher-${item.key}` }, { $set: { role: 'PUBLISHER', status: 'ACTIVE', personalProfile: { nickname: item.name, avatar: '', bio: '虚构演示身份', gender: item.gender, updatedAt: now } } }, { upsert: true, new: true })
    const consent = item.showWechat || item.showPhone ? now : undefined
    const profile = await ArtistProfileModel.findOneAndUpdate({ userId: user._id }, { $set: { displayName: item.name, serviceGenderScope: item.serviceGenderScope, avatar: images[item.image], bio: `${item.name}的演示资料，仅用于功能验收，不代表真实用户或服务承诺。`, areaIds: item.areaIds, styles: item.styles, scenes: item.scenes, referencePrice: item.price, rating: 'rating' in item ? item.rating : undefined, services: [{ id: `service-${item.key}`, name: `${item.styles[0]}服务`, description: '演示服务，具体内容需先微信沟通确认', referencePrice: item.price, priceUnit: '次' }], serviceNotes: '演示价格仅供界面测试。', contacts: { wechatId: item.wechatId, phone: item.phone, showWechat: item.showWechat, showPhone: item.showPhone, contactConsentAt: consent, contactUpdatedAt: now }, status: item.status, rejectReason: item.status === 'REJECTED' ? '请补充更清晰的头像和服务说明。' : undefined, disabled: false, isDemo: true } }, { upsert: true, new: true })
    ids.set(item.key, String(profile._id))
  }
  const workSeeds = [
    ['01', 'peach', 0, '清透桃色日常妆', '日常妆', '日常', 'sysu-zhuhai', 268, 26], ['02', 'peach', 0, '毕业照柔光妆', '写真妆', '毕业照', 'sysu-zhuhai', 398, 0], ['03', 'peach', 0, '晴日约会奶油肌', '约会妆', '写真拍摄', 'sysu-zhuhai', 398, 18],
    ['04', 'bridal', 1, '温柔光感新娘妆', '新娘妆', '婚礼', 'sysu-zhuhai', 1680, 31], ['05', 'bridal', 1, '试妆自然眉眼', '新娘妆', '婚礼', 'sysu-zhuhai', 680, 0], ['06', 'bridal', 1, '正式活动低盘发', '写真妆', '写真拍摄', 'sysu-zhuhai', 760, 0],
    ['07', 'stage', 2, '珊瑚色舞台眼线', '舞台妆', '舞台演出', 'sysu-zhuhai', 360, 14], ['08', 'stage', 2, '社团演出高辨识妆', '舞台妆', '舞台演出', 'sysu-zhuhai', 320, 0], ['09', 'stage', 2, '创意写真暖色妆', '写真妆', '写真拍摄', 'sysu-zhuhai', 420, 0],
    ['10', 'character', 3, '雾玫原创角色妆', '角色妆', '角色扮演', 'sysu-zhuhai', 420, 0], ['11', 'character', 3, '冷调主题写真妆', '写真妆', '写真拍摄', 'sysu-zhuhai', 560, 0], ['12', 'character', 3, '轻舞台角色造型', '角色妆', '舞台演出', 'sysu-zhuhai', 620, 0],
  ] as const
  for (const [key, artistKey, imageIndex, title, style, scene, areaId, referencePrice, favoriteCount] of workSeeds) await WorkModel.findOneAndUpdate({ title, isDemo: true }, { $set: { artistId: ids.get(artistKey), image: images[imageIndex], title, description: `${title}为演示作品，用于验证浏览、筛选和详情展示。`, tags: [style, scene], style, scene, areaId, referencePrice, favoriteCount, status: 'APPROVED', rightsConfirmed: true, isDemo: true } }, { upsert: true, new: true })
  for (const [artistKey, title, style, scene, status, imageIndex, referencePrice] of [
    ['pending', '待审核作品', '日常妆', '日常', 'PENDING', 0, 299],
    ['rejected', '驳回作品', '舞台妆', '舞台演出', 'REJECTED', 2, 300],
  ] as const) await WorkModel.findOneAndUpdate({ title, isDemo: true }, { $set: { artistId: ids.get(artistKey), image: images[imageIndex], title, description: `${title}为演示作品，不应进入游客公开目录。`, tags: [style], style, scene, areaId: 'sysu-zhuhai', referencePrice, status, rejectReason: status === 'REJECTED' ? '作品说明不足。' : undefined, rightsConfirmed: true, isDemo: true } }, { upsert: true, new: true })
  await FeedbackReportModel.findOneAndUpdate({ targetType: 'APP', targetId: 'demo-seed-report' }, { $set: { targetType: 'APP', targetId: 'demo-seed-report', reason: 'FALSE_INFORMATION', description: '演示举报：请核对服务说明。', status: 'PENDING' } }, { upsert: true })
  console.log('小咪约妆演示数据已写入：6 份资料、14 个作品（12 个公开）及 1 条演示举报。')
} finally { await disconnectDatabase() }

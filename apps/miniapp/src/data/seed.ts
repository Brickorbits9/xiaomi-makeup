import {
  AvailabilityStatus,
  ContentReviewStatus,
  OrderStatus,
  PaymentMockStatus,
  UserRole,
  VerificationStatus,
  type ArtistProfile,
  type ArtistService,
  type AuditLog,
  type AvailabilitySlot,
  type Comment,
  type HotArea,
  type Message,
  type Order,
  type Post,
  type Review,
  type User,
  type VerificationApplication,
} from '@aphro/contracts'

export interface SeedData {
  currentUser: User
  areas: HotArea[]
  artists: ArtistProfile[]
  posts: Post[]
  services: ArtistService[]
  slots: AvailabilitySlot[]
  orders: Order[]
  messages: Message[]
  reviews: Review[]
  comments: Comment[]
  verificationApplications: VerificationApplication[]
  auditLogs: AuditLog[]
}

function dateAfter(days: number): string {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + days)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const now = new Date().toISOString()

const artists: ArtistProfile[] = [
  {
    id: 'artist-lin', userId: 'user-lin', displayName: '林雾', avatar: '', coverTone: 'pearl', verificationStatus: VerificationStatus.APPROVED,
    bio: '舞台妆与清透写真妆造。重视皮肤质感，也重视准时抵达。', skills: ['清冷', '舞台', '发型'], sceneTags: ['高校舞台', '写真'], areaIds: ['area-xiaoguwei'], areaName: '小谷围岛 · 广美附近',
    stats: { completedOrders: 36, rating: 4.9, onTimeRate: 0.97, reviewCount: 28 }, nextAvailableLabel: '本周六可约', featured: true,
  },
  {
    id: 'artist-yun', userId: 'user-yun', displayName: '云岫造型', avatar: '', coverTone: 'rose', verificationStatus: VerificationStatus.APPROVED,
    bio: '角色还原与复杂假发造型，提供妆前沟通清单。', skills: ['角色还原', '假发', '创意'], sceneTags: ['二次元 / 角色', '同人拍摄'], areaIds: ['area-xiaoguwei'], areaName: '小谷围岛 · 广大附近',
    stats: { completedOrders: 52, rating: 4.8, onTimeRate: 0.95, reviewCount: 41 }, nextAvailableLabel: '8 月 2 日可约', featured: true,
  },
  {
    id: 'artist-qiao', userId: 'user-qiao', displayName: '乔乔 Atelier', avatar: '', coverTone: 'gold', verificationStatus: VerificationStatus.APPROVED,
    bio: '毕业照、约拍与轻法式妆发，偏爱自然光里的细腻妆感。', skills: ['法式', '甜美', '写真'], sceneTags: ['毕业拍摄', '日常活动'], areaIds: ['area-xiaoguwei'], areaName: '小谷围岛 · 华师附近',
    stats: { completedOrders: 18, rating: 4.9, onTimeRate: 1, reviewCount: 14 }, nextAvailableLabel: '明天下午可约', featured: true,
  },
  {
    id: 'artist-xi', userId: 'user-xi', displayName: '熹微', avatar: '', coverTone: 'sage', verificationStatus: VerificationStatus.APPROVED,
    bio: '声乐、舞蹈与主持舞台妆，支持多人连续妆造。', skills: ['舞台', '古典', '多人妆造'], sceneTags: ['舞蹈 / 声乐', '主持'], areaIds: ['area-xiaoguwei'], areaName: '小谷围岛 · 星海附近',
    stats: { completedOrders: 67, rating: 4.7, onTimeRate: 0.96, reviewCount: 55 }, nextAvailableLabel: '周日可约', featured: false,
  },
]

const posts: Post[] = [
  ['post-1', 'artist-lin', '薄雾银灰舞台妆', '为舞蹈剧目调整眼妆结构，远看有力度，近看保留皮肤质感。', ['清冷', '舞台'], '高校舞台', 'service-lin-stage', 'pearl', 0.78],
  ['post-2', 'artist-yun', '海盐蓝角色还原', '蓝灰发色与冷调眼妆统一，假发发际线做了自然过渡。', ['角色还原', '创意'], '二次元 / 角色', 'service-yun-cos', 'ink', 1.25],
  ['post-3', 'artist-qiao', '午后法式写真', '轻薄底妆与低饱和唇色，适合毕业写真和自然光约拍。', ['法式', '写真'], '写真', 'service-qiao-photo', 'rose', 0.92],
  ['post-4', 'artist-xi', '古典舞台金棕妆', '强调眉眼走向与舞台灯光下的轮廓，发型利落稳定。', ['古典', '舞台'], '舞蹈 / 声乐', 'service-xi-stage', 'gold', 1.1],
  ['post-5', 'artist-lin', '毕业季清透妆发', '适配学士服与室外拍摄，控制油光并保留自然肤质。', ['清透', '毕业拍摄'], '写真', 'service-lin-photo', 'sage', 1.3],
  ['post-6', 'artist-yun', '赤红武侠角色造型', '利落眼尾与高马尾假发固定，适合全天外景。', ['角色还原', '古典'], '二次元 / 角色', 'service-yun-cos', 'rose', 0.82],
  ['post-7', 'artist-qiao', '日常重要场合妆', '不过度改变五官，细节干净、耐看，适合主持或聚会。', ['日系', '日常'], '日常 / 活动', 'service-qiao-daily', 'stone', 1.18],
  ['post-8', 'artist-xi', '合唱晚会群体妆造', '统一妆面色调，并按出场顺序安排连续妆造。', ['舞台', '多人妆造'], '高校舞台', 'service-xi-stage', 'ink', 0.88],
].map(([id, artistId, title, content, tags, scene, linkedServiceId, tone, aspect], index) => ({
  id: String(id), artistId: String(artistId),
  media: [{ id: `media-${index + 1}`, url: '', alt: `${title}演示作品`, aspectRatio: Number(aspect), tone: tone as ArtistProfile['coverTone'] }],
  title: String(title), content: String(content), tags: tags as string[], scene: String(scene), areaId: 'area-xiaoguwei', areaName: '广州大学城 · 小谷围岛',
  linkedServiceId: String(linkedServiceId), reviewStatus: ContentReviewStatus.APPROVED,
  metrics: { likes: 24 + index * 7, favorites: 9 + index * 3, comments: 2 + (index % 5) }, createdAt: new Date(Date.now() - index * 86400000).toISOString(),
}))

const services: ArtistService[] = [
  { id: 'service-lin-stage', artistId: 'artist-lin', name: '单人舞台妆发', summary: '适合舞蹈、声乐、主持与舞台演出', priceFrom: 298, priceUnit: '人/次', durationMin: 150, bufferMin: 30, scenes: ['高校舞台', '主持'], inclusions: ['底妆与定妆', '眼妆与舞台轮廓', '基础发型', '饰品协助固定'], addons: [{ id: 'a1', name: '早起服务', price: 50, unit: '次' }], preparation: ['提前一天发送服装与舞台灯光参考', '到场前完成基础护肤', '如有过敏史请主动说明'], cancellationPolicy: '确认后如需取消，请尽早在订单内说明。MVP 不产生真实退款。', status: ContentReviewStatus.APPROVED },
  { id: 'service-lin-photo', artistId: 'artist-lin', name: '清透写真妆发', summary: '适合毕业照、个人写真与约拍', priceFrom: 238, priceUnit: '人/次', durationMin: 120, bufferMin: 30, scenes: ['写真', '毕业拍摄'], inclusions: ['清透底妆', '眼妆与修容', '基础发型'], addons: [], preparation: ['携带服装参考', '到场前不自行粘贴假睫毛'], cancellationPolicy: '确认后如需取消，请在订单内协商。', status: ContentReviewStatus.APPROVED },
  { id: 'service-yun-cos', artistId: 'artist-yun', name: '角色妆造与假发', summary: '根据角色设定完成妆面与基础假发造型', priceFrom: 388, priceUnit: '人/次', durationMin: 210, bufferMin: 45, scenes: ['二次元 / 角色'], inclusions: ['角色妆面', '假发佩戴与基础修饰', '饰品固定协助'], addons: [{ id: 'a2', name: '复杂假发重造', price: 120, unit: '顶' }], preparation: ['至少提前 48 小时发送角色三视图', '假发需提前确认状态'], cancellationPolicy: '复杂假发准备后取消，演示流程仅记录状态，不产生真实费用。', status: ContentReviewStatus.APPROVED },
  { id: 'service-qiao-photo', artistId: 'artist-qiao', name: '法式写真妆发', summary: '自然光与棚拍均适用的轻法式妆发', priceFrom: 268, priceUnit: '人/次', durationMin: 135, bufferMin: 30, scenes: ['写真', '毕业拍摄'], inclusions: ['完整妆面', '卷发或盘发二选一', '拍摄前补妆'], addons: [], preparation: ['发送服装颜色与领型', '说明拍摄环境'], cancellationPolicy: '请至少提前 24 小时沟通调整。', status: ContentReviewStatus.APPROVED },
  { id: 'service-qiao-daily', artistId: 'artist-qiao', name: '重要场合妆发', summary: '聚会、主持、仪式与普通拍摄', priceFrom: 198, priceUnit: '人/次', durationMin: 100, bufferMin: 20, scenes: ['日常 / 活动'], inclusions: ['完整妆面', '简约发型'], addons: [], preparation: ['保持面部清洁', '可携带常用隐形眼镜'], cancellationPolicy: '请在订单内说明变更。', status: ContentReviewStatus.APPROVED },
  { id: 'service-xi-stage', artistId: 'artist-xi', name: '舞台妆造', summary: '支持单人及多人连续妆造', priceFrom: 288, priceUnit: '人/次', durationMin: 130, bufferMin: 25, scenes: ['高校舞台', '舞蹈 / 声乐'], inclusions: ['抗灯光底妆', '舞台眼妆', '稳固发型'], addons: [{ id: 'a3', name: '多人连续服务', price: 240, unit: '增加 3 人' }], preparation: ['多人订单请填写准确人数', '提供出场顺序和统一造型要求'], cancellationPolicy: '多人档期调整需提前沟通。', status: ContentReviewStatus.APPROVED },
]

const slots: AvailabilitySlot[] = artists.flatMap((artist, artistIndex) =>
  [1, 2, 4, 6, 8, 11].flatMap((day, dayIndex) =>
    ['10:00', '14:30'].map((startAt, timeIndex) => ({
      id: `slot-${artistIndex}-${dayIndex}-${timeIndex}`,
      artistId: artist.id,
      date: dateAfter(day + artistIndex),
      startAt,
      endAt: startAt === '10:00' ? '12:30' : '17:00',
      status: AvailabilityStatus.AVAILABLE,
    })),
  ),
)

if (slots[0]) {
  slots[0] = { ...slots[0], status: AvailabilityStatus.BOOKED, orderId: 'order-demo-confirmed' }
}

export const seedData: SeedData = {
  currentUser: { id: 'user-demo', nickname: '小咪', avatar: '', roles: [UserRole.CONSUMER], defaultAreaId: 'area-xiaoguwei', status: 'ACTIVE', privacyVersion: '2026-07', createdAt: now },
  areas: [
    { id: 'area-xiaoguwei', cityCode: '440100', districtCode: '440113', name: '广州大学城 · 小谷围岛', shortName: '小谷围岛', description: '高校、艺术活动与妆造服务密集的首发试点区域', status: 'HOT' },
    { id: 'area-haizhu', cityCode: '440100', districtCode: '440105', name: '广州 · 海珠', shortName: '海珠', description: '候选地区，当前仅用于筛选占位', status: 'CANDIDATE' },
  ],
  artists,
  posts,
  services,
  slots,
  orders: [
    { id: 'order-demo-confirmed', consumerId: 'user-demo', artistId: 'artist-lin', serviceId: 'service-lin-stage', slotId: slots[0]?.id ?? 'slot-0-0-0', requirement: { scene: '高校舞台', peopleCount: 1, style: '清冷', roleAndOutfit: '银灰色现代舞服装', areaPreference: '广美生活区附近公共区域', allergyNotes: '无', referenceImages: [] }, pricing: { servicePrice: 298, addonEstimate: 0, mockDeposit: 29.8, currency: 'CNY' }, status: OrderStatus.CONFIRMED, paymentMockStatus: PaymentMockStatus.NOT_STARTED, createdAt: now, updatedAt: now },
    { id: 'order-demo-closed', consumerId: 'user-demo', artistId: 'artist-qiao', serviceId: 'service-qiao-photo', slotId: 'historical-slot', requirement: { scene: '写真', peopleCount: 1, style: '法式', roleAndOutfit: '浅色连衣裙', areaPreference: '大学城南地铁站附近', allergyNotes: '无', referenceImages: [] }, pricing: { servicePrice: 268, addonEstimate: 0, finalPrice: 268, mockDeposit: 26.8, currency: 'CNY' }, status: OrderStatus.CLOSED, paymentMockStatus: PaymentMockStatus.DEPOSIT_SIMULATED, createdAt: new Date(Date.now() - 14 * 86400000).toISOString(), updatedAt: now },
  ],
  messages: [
    { id: 'message-system', orderId: 'order-demo-confirmed', senderId: 'SYSTEM', type: 'SYSTEM', content: '预约已由妆造师确认，请在订单内沟通见面地点与准备事项。', riskFlags: [], createdAt: now },
    { id: 'message-artist', orderId: 'order-demo-confirmed', senderId: 'user-lin', type: 'TEXT', content: '你好，我看到了服装说明。方便再补一张舞台灯光参考吗？', riskFlags: [], createdAt: now },
  ],
  reviews: [],
  comments: [
    { id: 'comment-1', postId: 'post-1', userId: 'user-qiao', nickname: '乔乔 Atelier', content: '灯光下的眼妆结构很稳。', riskFlags: [], createdAt: now },
  ],
  verificationApplications: [
    { id: 'verification-demo', userId: 'user-demo', realNameMasked: '陈*', serviceArea: '广州大学城 · 小谷围岛', bio: '舞台与写真妆造练习者', skills: ['舞台', '写真'], materials: ['TEST_MATERIAL_REFERENCE'], representativePostIds: ['draft-1', 'draft-2', 'draft-3'], rightsConfirmed: true, status: VerificationStatus.DRAFT, createdAt: now, updatedAt: now },
  ],
  auditLogs: [],
}

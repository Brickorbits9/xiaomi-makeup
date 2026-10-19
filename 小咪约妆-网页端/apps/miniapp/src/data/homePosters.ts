// 首页视觉配置独立于预约、收藏和活动数据，不改动接口或持久化键。
export type HomePosterAction =
  | { type: 'match' }
  | { type: 'discover'; mode?: 'artists' | 'works'; style?: string }
  | { type: 'campaign'; campaignId?: string }

type PosterContent = {
  id: string
  image: string
  alt: string
  eyebrow: string
  title: string
  enabled: boolean
  order: number
  action?: HomePosterAction
}

export type HomePoster = PosterContent & (
  | { kind: 'brand' | 'event' | 'collaboration'; sponsorName?: never }
  | { kind: 'ad'; sponsorName: string }
)

// 试运行只展示品牌图，不虚构活动、联名或广告。
// 后续新增海报只需追加配置。广告必须填写 sponsorName，活动跳转公共活动页。
export const homePosters: readonly HomePoster[] = [
  {
    id: 'brand-coming-soon',
    kind: 'brand',
    image: '/static/home/poster-brush.jpg',
    alt: '玫瑰粉化妆刷与腮红盒插画，品牌预告',
    eyebrow: 'MILOW ON CAMPUS',
    title: '校园里的约妆，从这里开始',
    enabled: true,
    order: 10,
  },
  {
    id: 'brand-inspiration',
    kind: 'brand',
    image: '/static/home/poster-mirror.jpg',
    alt: '玫瑰粉圆镜与口红插画，妆容灵感',
    eyebrow: 'A LITTLE INSPIRATION',
    title: '今天，也为自己心动',
    enabled: true,
    order: 20,
    action: { type: 'discover', mode: 'works' },
  },
]

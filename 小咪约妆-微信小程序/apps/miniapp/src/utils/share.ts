export const defaultShare = {
  title: '小咪约妆｜校园妆造，从作品到预约',
  path: '/pages/home/index',
}

export function workShare(id: string, title: string) {
  return { title: `${title}｜小咪约妆`, path: `/pages/works/detail?id=${encodeURIComponent(id)}` }
}

export function artistShare(id: string, displayName: string) {
  return { title: `${displayName}的妆容作品｜小咪约妆`, path: `/pages/artist/index?id=${encodeURIComponent(id)}` }
}

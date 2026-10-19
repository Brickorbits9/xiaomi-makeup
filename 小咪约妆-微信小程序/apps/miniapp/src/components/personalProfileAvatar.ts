import { runtimeConfig, uploadImages } from '@/services/api'

export const personalProfileAvatars = [
  { name: '小云', path: '/static/avatars/cloud.svg' },
  { name: '嫩芽', path: '/static/avatars/sage.svg' },
  { name: '蜜桃', path: '/static/avatars/peach.svg' },
  { name: '晴天', path: '/static/avatars/sun.svg' },
] as const

export function personalAvatarDisplayPath(path: string): string {
  return personalProfileAvatars.some((avatar) => avatar.path === path) ? path.replace(/\.svg$/, '.png') : path
}

// Demo avatars must survive a restart; a picker blob or temporary path cannot.
async function persistDemoAvatar(path: string): Promise<string> {
  // #ifdef H5
  return compactBrowserAvatar(path)
  // #endif
  // #ifndef H5
  return new Promise<string>((resolve, reject) => {
    uni.saveFile({
      tempFilePath: path,
      success: ({ savedFilePath }) => resolve(savedFilePath),
      fail: () => reject(new Error('头像未能保存在本机。请检查可用空间后重试，或选择内置头像。')),
    })
  })
  // #endif
}

// #ifdef H5
async function compactBrowserAvatar(path: string): Promise<string> {
  const picture = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('这张图片暂时无法读取，请重新选择，或使用内置头像。'))
    image.src = path
  })
  if (!picture.naturalWidth || !picture.naturalHeight) throw new Error('图片尺寸无效，请换一张图片。')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器暂时无法处理图片，请选择内置头像。')
  let size = 384
  while (size >= 96) {
    canvas.width = size
    canvas.height = size
    context.fillStyle = '#FFFCFA'
    context.fillRect(0, 0, size, size)
    const edge = Math.min(picture.naturalWidth, picture.naturalHeight)
    context.drawImage(picture, (picture.naturalWidth - edge) / 2, (picture.naturalHeight - edge) / 2, edge, edge, 0, 0, size, size)
    for (const quality of [0.88, 0.72, 0.55]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      const encoded = data.split(',')[1] || ''
      if (data.startsWith('data:image/jpeg;base64,') && encoded.length * 3 / 4 <= 200 * 1024) return data
    }
    size = Math.floor(size * 0.75)
  }
  throw new Error('头像图片仍然较大，请换一张图片，或选择内置头像。')
}
// #endif

export async function choosePersonalAvatar(isCurrent: () => boolean): Promise<string | undefined> {
  const chosen = await uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'] })
  if (!isCurrent()) return
  const path = Array.isArray(chosen.tempFilePaths) ? chosen.tempFilePaths[0] : chosen.tempFilePaths
  if (!path) throw new Error('没有读到图片，请重新选择。')
  const avatar = runtimeConfig.isDemo ? await persistDemoAvatar(path) : (await uploadImages([path]))[0]
  if (!isCurrent()) return
  if (!avatar) throw new Error('头像上传未完成，请重新选择图片。')
  return avatar
}

export function personalAvatarError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String((cause as { errMsg?: string })?.errMsg || '')
  if (/cancel/i.test(message)) return ''
  if (/auth|denied|privacy|permission|authorize/i.test(message)) return '尚未获得相册或相机访问权限。可以允许访问后重试，也可以选择内置头像。'
  return message || '头像暂时没有上传成功，请重试，或选择内置头像。'
}

export function activatePersonalProfileButton(event: KeyboardEvent) {
  // #ifdef H5
  if (!['Enter', ' '].includes(event.key) || !(event.target instanceof HTMLElement)) return
  const button = event.target.closest<HTMLElement>('uni-button[tabindex="0"]')
  if (!button || button.hasAttribute('disabled')) return
  event.preventDefault(); event.stopPropagation()
  if (!event.repeat) button.click()
  // #endif
}

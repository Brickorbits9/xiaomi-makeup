import type { Booking } from '@makeup-tool/contracts'

/** Keep calendar data minimal: no contact number, private notes or customer archive. */
export function bookingCalendarFile(booking: Pick<Booking, 'id' | 'startAt' | 'endAt' | 'artistName' | 'serviceName' | 'location'>, now = new Date()) {
  const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
  const time = (value: string | Date) => {
    const parsed = new Date(value)
    if (!Number.isFinite(parsed.getTime())) throw new Error('预约时间无效，请重新加载预约')
    return parsed.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  }
  const uid = booking.id.replace(/[^a-zA-Z0-9_-]/g, '')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Milow Make-Up//Booking Calendar//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}@milow-makeup`, `DTSTAMP:${time(now)}`, `DTSTART:${time(booking.startAt)}`, `DTEND:${time(booking.endAt)}`,
    `SUMMARY:${escape(`${booking.serviceName} · ${booking.artistName}`)}`, `LOCATION:${escape(booking.location || '地点待双方确认')}`,
    'DESCRIPTION:小咪约妆预约。请以双方微信沟通和应用内最新预约状态为准。',
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:小咪约妆预约将在一小时后开始', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
}

// #ifdef H5
export async function copyBrowserText(value: string): Promise<boolean> {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(value); return true } } catch { /* Try the browser's direct clipboard action. */ }
  const field = document.createElement('textarea')
  field.value = value; field.setAttribute('readonly', ''); field.style.position = 'fixed'; field.style.opacity = '0'; field.style.pointerEvents = 'none'
  document.body.appendChild(field); field.select()
  try { return document.execCommand('copy') } catch { return false } finally { field.remove() }
}

export async function shareBrowserPage(title: string, path: string) {
  const base = new URL(window.location.href)
  base.hash = path
  const url = base.toString()
  try {
    if (navigator.share) { await navigator.share({ title, url }); return }
    if (await copyBrowserText(url)) { uni.showToast({ title: '页面链接已复制', icon: 'none' }); return }
    uni.showModal({ title: '分享页面', content: url, showCancel: false, confirmText: '知道了' })
  } catch (cause) {
    if (!(cause instanceof DOMException && cause.name === 'AbortError')) uni.showToast({ title: '分享未完成，请重试', icon: 'none' })
  }
}

export function downloadBookingCalendar(booking: Booking) {
  const blob = new Blob([bookingCalendarFile(booking)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = `小咪约妆-预约-${booking.id.replace(/[^a-zA-Z0-9_-]/g, '')}.ics`
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  uni.showModal({ title: '添加日历提醒', content: '已生成日历文件，请在手机或电脑日历中打开并确认导入。提醒由设备日历发送；取消或改期后请同步更新日历，应用内预约状态为准。网页通知可在工作台查看，微信订阅消息需在小程序中授权。', showCancel: false, confirmText: '知道了' })
}
// #endif

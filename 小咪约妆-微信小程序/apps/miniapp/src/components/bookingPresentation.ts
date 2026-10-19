import { BookingStatus } from '@makeup-tool/contracts'
import { bookingCalendarDate, bookingTimeLabel, toBookingInstant } from '@makeup-tool/validation'

export const bookingStatusText: Record<BookingStatus, string> = {
  [BookingStatus.REQUESTED]: '待化妆师确认', [BookingStatus.CONFIRMED]: '已确认', [BookingStatus.DECLINED]: '未接受', [BookingStatus.CANCELLED]: '已取消', [BookingStatus.COMPLETED]: '已完成',
}
export function localDate(value: string | Date) { return bookingCalendarDate(typeof value === 'string' ? value : value.toISOString()) }
export function localTime(value: string) { return bookingTimeLabel(value) }
export function bookingTime(startAt: string, endAt: string) { return `${localDate(startAt)} ${localTime(startAt)}—${localDate(startAt) === localDate(endAt) ? '' : `${localDate(endAt)} `}${localTime(endAt)}` }
export function toInstant(date: string, time: string) { return toBookingInstant(date, time) }
export const timeOptions = Array.from({ length: 96 }, (_, index) => `${String(Math.floor(index / 4)).padStart(2, '0')}:${String(index % 4 * 15).padStart(2, '0')}`)

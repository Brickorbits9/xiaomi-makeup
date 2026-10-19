import { describe, expect, it } from 'vitest'
import { bookingCalendarFile } from './browserCapabilities'

describe('browser booking calendar', () => {
  const booking = { id: 'booking-1', startAt: '2026-10-15T03:00:00.000Z', endAt: '2026-10-15T04:00:00.000Z', artistName: '小桃', serviceName: '新娘妆', location: '大学城; A区, 2楼\n门口' }
  it('exports unambiguous UTC times and one-hour device reminder', () => {
    const result = bookingCalendarFile(booking, new Date('2026-10-13T01:00:00Z'))
    expect(result).toContain('DTSTART:20261015T030000Z\r\nDTEND:20261015T040000Z')
    expect(result).toContain('TRIGGER:-PT1H')
    expect(result).toContain('LOCATION:大学城\\; A区\\, 2楼\\n门口')
    expect(result).not.toMatch(/contactPhone|notes|客户档案/)
  })
  it('rejects invalid dates rather than exporting a misleading event', () => {
    expect(() => bookingCalendarFile({ ...booking, startAt: 'invalid' })).toThrow('预约时间无效')
  })
})

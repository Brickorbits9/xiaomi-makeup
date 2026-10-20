import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { bookingCalendarDate, ENABLED_CAMPUS_AREA_IDS, toBookingInstant } from '@makeup-tool/validation'
import { createApp } from '../app.js'
import { ArtistProfileModel, UserModel } from '../models/index.js'
import { AvailabilityModel, BookingModel } from '../models/Portal.js'

const artistId = new Types.ObjectId()
const ownerId = new Types.ObjectId()
const date = bookingCalendarDate(new Date(Date.now() + 2 * 86400_000).toISOString())
const startAt = new Date(toBookingInstant(date, '10:00'))
const endAt = new Date(toBookingInstant(date, '11:00'))
let server: Server, base: string

function query<T>(value: T)
{
  const result = { select: () => result, lean: async () => value }
  return result
}

beforeAll(async () =>
{
  server = createApp().listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/calendar/public-availability`
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => await new Promise<void>(resolve => server.close(() => resolve())))

describe('公开批量忙闲查询', () =>
{
  it('仅公开有效校区与有效账号的忙闲时间，合并重叠且不返回业务标识和客户资料', async () =>
  {
    const profiles = vi.spyOn(ArtistProfileModel, 'find').mockReturnValue(query([{ _id: artistId, userId: ownerId }]) as never)
    const users = vi.spyOn(UserModel, 'find').mockReturnValue(query([{ _id: ownerId }]) as never)
    const blocks = vi.spyOn(AvailabilityModel, 'find').mockReturnValue(query([{ artistId, startAt, endAt, note: '私人安排', _id: 'block-private-id' }]) as never)
    const bookings = vi.spyOn(BookingModel, 'find').mockReturnValue(query([{ artistId, startAt, endAt, _id: 'booking-private-id', consumerName: '客户姓名', contactPhone: '13812345678', publisherUserId: ownerId }]) as never)
    const response = await fetch(`${base}?artistIds=${artistId}&date=${date}`)
    const result = await response.json() as { data: unknown }
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(result.data).toEqual({ date, checkedAt: expect.any(String), artists: [{ artistId: String(artistId), checked: true, busy: [{ startAt: startAt.toISOString(), endAt: endAt.toISOString() }] }] })
    expect(JSON.stringify(result.data)).not.toMatch(/私人|客户姓名|13812345678|publisherUserId|booking-private-id|block-private-id/)
    expect(profiles.mock.calls[0]?.[0]).toMatchObject({ status: 'APPROVED', disabled: false, areaIds: { $in: [...ENABLED_CAMPUS_AREA_IDS] } })
    expect(users.mock.calls[0]?.[0]).toMatchObject({ status: { $in: ['ACTIVE', 'NORMAL'] } })
    expect(blocks.mock.calls[0]?.[0]).toMatchObject({ startAt: { $lt: new Date(Date.parse(toBookingInstant(date, '00:00')) + 86400_000) }, endAt: { $gt: new Date(toBookingInstant(date, '00:00')) } })
    expect(bookings.mock.calls[0]?.[0]).toMatchObject({ status: { $in: ['REQUESTED', 'CONFIRMED'] } })
  })
  it('账号停用后不给出可用结论且不读取私有日程', async () =>
  {
    vi.spyOn(ArtistProfileModel, 'find').mockReturnValue(query([{ _id: artistId, userId: ownerId }]) as never)
    vi.spyOn(UserModel, 'find').mockReturnValue(query([]) as never)
    const blocks = vi.spyOn(AvailabilityModel, 'find')
    const bookings = vi.spyOn(BookingModel, 'find')
    const result = await (await fetch(`${base}?artistIds=${artistId}&date=${date}`)).json() as { data: unknown }
    expect(result.data).toMatchObject({ artists: [{ artistId: String(artistId), checked: false, busy: [] }] })
    expect(blocks).not.toHaveBeenCalled()
    expect(bookings).not.toHaveBeenCalled()
  })
  it('在读取数据前限制查询数量、真实日期和未来范围', async () =>
  {
    const profiles = vi.spyOn(ArtistProfileModel, 'find')
    for (const suffix of [`artistIds=${artistId}&date=2026-02-31`, `artistIds=${artistId}&date=2020-01-01`, `artistIds=${artistId}&date=2030-01-01`, `artistIds=${Array(13).fill(artistId).join(',')}&date=${date}`]) expect((await fetch(`${base}?${suffix}`)).status).toBe(422)
    expect(profiles).not.toHaveBeenCalled()
  })
  it('只读剔除到期申请，保留截止前申请与已确认预约，兼容旧24小时截止', async () =>
  {
    const at = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(at)
    vi.spyOn(ArtistProfileModel, 'find').mockReturnValue(query([{ _id: artistId, userId: ownerId }]) as never)
    vi.spyOn(UserModel, 'find').mockReturnValue(query([{ _id: ownerId }]) as never)
    vi.spyOn(AvailabilityModel, 'find').mockReturnValue(query([]) as never)
    const row = (hour: number, expiry: number | undefined, created: number, status = 'REQUESTED') => ({ artistId, status, startAt: new Date(toBookingInstant(date, `${hour}:00`)), endAt: new Date(toBookingInstant(date, `${hour + 1}:00`)), createdAt: new Date(created), ...(expiry === undefined ? {} : { requestExpiresAt: new Date(expiry) }) })
    vi.spyOn(BookingModel, 'find').mockReturnValue(query([row(10, at, at - 3600_000), row(11, at + 1, at - 3600_000), row(12, at - 1, at - 3600_000, 'CONFIRMED'), row(14, undefined, at - 86400_000), row(15, undefined, at - 86400_000 + 1)]) as never)
    const write = vi.spyOn(BookingModel, 'updateMany')
    const result = await (await fetch(`${base}?artistIds=${artistId}&date=${date}`)).json() as { data: unknown }
    expect(result.data).toMatchObject({ artists: [{ checked: true, busy: [{ startAt: toBookingInstant(date, '11:00'), endAt: toBookingInstant(date, '13:00') }, { startAt: toBookingInstant(date, '15:00'), endAt: toBookingInstant(date, '16:00') }] }] })
    expect(write).not.toHaveBeenCalled()
  })
})

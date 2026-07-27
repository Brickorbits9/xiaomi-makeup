import {
  AvailabilityStatus,
  ErrorCode,
  OrderStatus,
  PaymentMockStatus,
  type ArtistProfile,
  type ArtistService,
  type AvailabilitySlot,
  type BookingRequirement,
  type Order,
} from '@aphro/contracts'
import { calculatePricing, detectTextRisk, validateRequirement } from '@aphro/validation'
import { findOne, getById, list } from '../../repositories/collections'
import { requireApprovedArtist, requireOrderParticipant } from '../../shared/authorization'
import { AppError, createMain, currentUser, db, objectPayload, stringField, type TransactionRef } from '../../shared/runtime'

function timestamp() { return new Date().toISOString() }

async function systemMessage(orderId: string, content: string) {
  await db.collection('messages').add({ data: { orderId, senderId: 'SYSTEM', type: 'SYSTEM', content, riskFlags: [], createdAt: timestamp() } })
}

export const main = createMain(async (action, payload) => {
  if (action === 'setAvailability') {
    const user = await currentUser(); const artist = await requireApprovedArtist(user)
    const date = stringField(payload, 'date'); const startAt = stringField(payload, 'startAt'); const endAt = stringField(payload, 'endAt')
    if (startAt >= endAt) throw new AppError(ErrorCode.VALIDATION_ERROR, '结束时间必须晚于开始时间')
    const duplicate = await findOne('availability', { artistId: artist.id, date, startAt, status: AvailabilityStatus.AVAILABLE })
    if (duplicate) throw new AppError(ErrorCode.SLOT_CONFLICT, '该时段已存在')
    const id = `slot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await db.collection('availability').doc(id).set({ data: { id, artistId: artist.id, date, startAt, endAt, status: AvailabilityStatus.AVAILABLE, createdAt: timestamp() } })
    return { id, status: AvailabilityStatus.AVAILABLE }
  }

  if (action === 'getAvailability') return list<AvailabilitySlot>('availability', { artistId: stringField(payload, 'artistId') }, 100)

  if (action === 'createOrder') {
    const user = await currentUser()
    const idempotencyKey = stringField(payload, 'idempotencyKey')
    const existing = await findOne<Order>('orders', { consumerId: user.id, idempotencyKey })
    if (existing) return existing
    const artistId = stringField(payload, 'artistId'); const serviceId = stringField(payload, 'serviceId'); const slotId = stringField(payload, 'slotId')
    const rawRequirement = objectPayload(payload.requirement)
    const requirement: BookingRequirement = {
      scene: stringField(rawRequirement, 'scene'),
      peopleCount: Number(rawRequirement.peopleCount),
      style: stringField(rawRequirement, 'style'),
      roleAndOutfit: stringField(rawRequirement, 'roleAndOutfit', false),
      areaPreference: stringField(rawRequirement, 'areaPreference'),
      allergyNotes: stringField(rawRequirement, 'allergyNotes', false),
      referenceImages: Array.isArray(rawRequirement.referenceImages) ? rawRequirement.referenceImages.filter((value): value is string => typeof value === 'string').slice(0, 6) : [],
    }
    const errors = validateRequirement(requirement)
    if (errors.length) throw new AppError(ErrorCode.VALIDATION_ERROR, errors[0] ?? '预约信息不完整')
    if (detectTextRisk(`${requirement.roleAndOutfit} ${requirement.areaPreference}`).length) throw new AppError(ErrorCode.CONTENT_RISK, '需求中可能含站外联系方式')
    const [artist, service, slot] = await Promise.all([
      getById<ArtistProfile>('artistProfiles', artistId), getById<ArtistService>('services', serviceId), getById<AvailabilitySlot>('availability', slotId),
    ])
    if (service.artistId !== artist.id || slot.artistId !== artist.id || slot.status !== AvailabilityStatus.AVAILABLE) throw new AppError(ErrorCode.SLOT_CONFLICT, '服务或档期已不可约')
    const orderId = `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; const now = timestamp()
    const order: Order & { idempotencyKey: string } = {
      id: orderId, idempotencyKey, consumerId: user.id, artistId, serviceId, slotId, requirement,
      pricing: calculatePricing(service.priceFrom), status: OrderStatus.PENDING, paymentMockStatus: PaymentMockStatus.NOT_STARTED, createdAt: now, updatedAt: now,
    }
    await db.collection('orders').doc(orderId).set({ data: order as unknown as Record<string, unknown> })
    await systemMessage(orderId, '预约需求已提交，订单会话已开启。')
    return order
  }

  if (action === 'confirmOrder') {
    const user = await currentUser(); const artist = await requireApprovedArtist(user); const orderId = stringField(payload, 'orderId')
    const result = await db.runTransaction(async (transaction: TransactionRef) => {
      const order = (await transaction.collection('orders').doc(orderId).get()).data as Order
      if (!order || order.artistId !== artist.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '不能确认他人的订单')
      if (order.status !== OrderStatus.PENDING) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '只有待确认订单可以确认')
      const slot = (await transaction.collection('availability').doc(order.slotId).get()).data as AvailabilitySlot
      if (!slot || slot.status !== AvailabilityStatus.AVAILABLE || slot.artistId !== artist.id) throw new AppError(ErrorCode.SLOT_CONFLICT, '该档期刚刚被占用')
      const now = timestamp()
      await transaction.collection('availability').doc(slot.id).update({ data: { status: AvailabilityStatus.BOOKED, orderId, updatedAt: now } })
      await transaction.collection('orders').doc(orderId).update({ data: { status: OrderStatus.CONFIRMED, updatedAt: now } })
      return { orderId, status: OrderStatus.CONFIRMED, slotStatus: AvailabilityStatus.BOOKED }
    })
    await systemMessage(orderId, '妆造师已确认预约，档期已经锁定。')
    return result
  }

  if (action === 'cancelOrder') {
    const user = await currentUser(); const orderId = stringField(payload, 'orderId'); const reason = stringField(payload, 'reason')
    const artist = await findOne<ArtistProfile>('artistProfiles', { userId: user.id })
    const order = await getById<Order>('orders', orderId); requireOrderParticipant(order, user, artist)
    if (![OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.IN_SERVICE].includes(order.status)) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '当前订单不能取消')
    await db.runTransaction(async (transaction: TransactionRef) => {
      const freshOrder = (await transaction.collection('orders').doc(orderId).get()).data as Order
      const slot = (await transaction.collection('availability').doc(freshOrder.slotId).get()).data as AvailabilitySlot
      const now = timestamp()
      await transaction.collection('orders').doc(orderId).update({ data: { status: OrderStatus.CANCELLED, cancelReason: reason, cancelledBy: user.id, updatedAt: now } })
      if (slot?.orderId === orderId) await transaction.collection('availability').doc(slot.id).update({ data: { status: AvailabilityStatus.AVAILABLE, orderId: '', updatedAt: now } })
    })
    await systemMessage(orderId, `订单已取消。原因：${reason}`)
    return { orderId, status: OrderStatus.CANCELLED }
  }

  if (action === 'simulateDeposit') {
    const user = await currentUser(); const orderId = stringField(payload, 'orderId'); const order = await getById<Order>('orders', orderId)
    if (order.consumerId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '仅预约用户可以确认模拟定金')
    if (order.status !== OrderStatus.CONFIRMED) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '订单确认后才能模拟定金')
    await db.collection('orders').doc(orderId).update({ data: { paymentMockStatus: PaymentMockStatus.DEPOSIT_SIMULATED, updatedAt: timestamp() } })
    await systemMessage(orderId, '测试定金状态已确认。本操作未调用支付接口，也未产生资金交易。')
    return { orderId, paymentMockStatus: PaymentMockStatus.DEPOSIT_SIMULATED }
  }

  if (action === 'advanceOrder') {
    const user = await currentUser(); const artist = await requireApprovedArtist(user); const orderId = stringField(payload, 'orderId'); const target = stringField(payload, 'target') as OrderStatus
    const order = await getById<Order>('orders', orderId)
    if (order.artistId !== artist.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '不能修改他人的订单')
    const allowed = (order.status === OrderStatus.CONFIRMED && target === OrderStatus.IN_SERVICE) || (order.status === OrderStatus.IN_SERVICE && target === OrderStatus.COMPLETED)
    if (!allowed) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '订单状态变化不合法')
    await db.collection('orders').doc(orderId).update({ data: { status: target, updatedAt: timestamp() } })
    await systemMessage(orderId, target === OrderStatus.IN_SERVICE ? '妆造服务已开始。' : '妆造师已发起完成，请消费者确认并评价。')
    return { orderId, status: target }
  }

  if (action === 'listOrders') {
    const user = await currentUser(); const asArtist = payload.asArtist === true
    if (asArtist) { const artist = await requireApprovedArtist(user); return list<Order>('orders', { artistId: artist.id }, 50) }
    return list<Order>('orders', { consumerId: user.id }, 50)
  }

  throw new Error(`Unknown order action: ${action}`)
})

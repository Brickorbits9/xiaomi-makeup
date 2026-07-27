import {
  AvailabilityStatus,
  ErrorCode,
  OrderStatus,
  PaymentMockStatus,
  RiskFlag,
  type AvailabilitySlot,
  type BookingRequirement,
  type Order,
  type OrderPricing,
} from '@aphro/contracts'

export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}

const transitions: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [OrderStatus.DRAFT]: [OrderStatus.PENDING, OrderStatus.CANCELLED],
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.IN_SERVICE, OrderStatus.CANCELLED],
  [OrderStatus.IN_SERVICE]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  [OrderStatus.COMPLETED]: [OrderStatus.CLOSED],
  [OrderStatus.CLOSED]: [],
  [OrderStatus.CANCELLED]: [],
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return transitions[from].includes(to)
}

export function transitionOrder(order: Order, to: OrderStatus, now: string): Order {
  if (!canTransitionOrder(order.status, to)) {
    throw new DomainError(ErrorCode.ORDER_STATE_INVALID, `订单不能从 ${order.status} 变为 ${to}`)
  }
  return { ...order, status: to, updatedAt: now }
}

export function confirmOrderWithSlot(order: Order, slot: AvailabilitySlot, now: string) {
  if (order.status !== OrderStatus.PENDING) {
    throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '只有待确认订单可以确认')
  }
  if (slot.status !== AvailabilityStatus.AVAILABLE || slot.artistId !== order.artistId) {
    throw new DomainError(ErrorCode.SLOT_CONFLICT, '该档期刚刚被占用，请选择其他时段')
  }
  return {
    order: transitionOrder(order, OrderStatus.CONFIRMED, now),
    slot: { ...slot, status: AvailabilityStatus.BOOKED, orderId: order.id },
  }
}

export function cancelOrderWithSlot(order: Order, slot: AvailabilitySlot, reason: string, now: string) {
  const cancelled = transitionOrder(order, OrderStatus.CANCELLED, now)
  const nextOrder: Order = { ...cancelled, cancelReason: reason }
  let nextSlot: AvailabilitySlot = slot
  if (slot.orderId === order.id) {
    const { orderId: _releasedOrderId, ...releasedSlot } = slot
    nextSlot = { ...releasedSlot, status: AvailabilityStatus.AVAILABLE }
  }
  return { order: nextOrder, slot: nextSlot }
}

export function simulateDeposit(order: Order, now: string): Order {
  if (order.status !== OrderStatus.CONFIRMED) {
    throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '订单确认后才能模拟支付定金')
  }
  return { ...order, paymentMockStatus: PaymentMockStatus.DEPOSIT_SIMULATED, updatedAt: now }
}

export function calculatePricing(servicePrice: number, addonEstimate = 0): OrderPricing {
  if (!Number.isFinite(servicePrice) || servicePrice < 0 || addonEstimate < 0) {
    throw new DomainError(ErrorCode.VALIDATION_ERROR, '费用不能为负数')
  }
  const total = servicePrice + addonEstimate
  return {
    servicePrice,
    addonEstimate,
    mockDeposit: Math.round(total * 0.1 * 100) / 100,
    currency: 'CNY',
  }
}

export function validateRequirement(requirement: BookingRequirement): string[] {
  const errors: string[] = []
  if (!requirement.scene.trim()) errors.push('请选择使用场景')
  if (!requirement.style.trim()) errors.push('请选择期望风格')
  if (!requirement.areaPreference.trim()) errors.push('请填写地点偏好')
  if (!Number.isInteger(requirement.peopleCount) || requirement.peopleCount < 1) errors.push('人数至少为 1')
  if (requirement.referenceImages.length > 6) errors.push('参考图最多 6 张')
  return errors
}

const phonePattern = /(?<!\d)1[3-9]\d{9}(?!\d)/
const wechatPattern = /(?:微信|vx|v信|weixin|加我)[\s:：_-]*[a-zA-Z][-_a-zA-Z0-9]{5,19}/i
const linkPattern = /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|cn|net|top)\b)/i

export function detectTextRisk(content: string): RiskFlag[] {
  const flags = new Set<RiskFlag>()
  if (phonePattern.test(content) || wechatPattern.test(content)) flags.add(RiskFlag.CONTACT_INFO)
  if (linkPattern.test(content)) flags.add(RiskFlag.EXTERNAL_LINK)
  return [...flags]
}

export function isChatWritable(status: OrderStatus): boolean {
  return ![OrderStatus.CANCELLED, OrderStatus.CLOSED].includes(status)
}

import { describe, expect, it } from 'vitest'
import {
  AvailabilityStatus,
  OrderStatus,
  PaymentMockStatus,
  RiskFlag,
  type AvailabilitySlot,
  type Order,
} from '@aphro/contracts'
import {
  DomainError,
  calculatePricing,
  cancelOrderWithSlot,
  confirmOrderWithSlot,
  detectTextRisk,
  simulateDeposit,
  transitionOrder,
} from './index'

const order: Order = {
  id: 'order-1',
  consumerId: 'consumer-1',
  artistId: 'artist-1',
  serviceId: 'service-1',
  slotId: 'slot-1',
  requirement: {
    scene: '写真', peopleCount: 1, style: '清冷', roleAndOutfit: '', areaPreference: '小谷围岛', allergyNotes: '', referenceImages: [],
  },
  pricing: calculatePricing(298),
  status: OrderStatus.PENDING,
  paymentMockStatus: PaymentMockStatus.NOT_STARTED,
  createdAt: '2026-07-27T00:00:00.000Z',
  updatedAt: '2026-07-27T00:00:00.000Z',
}

const slot: AvailabilitySlot = {
  id: 'slot-1', artistId: 'artist-1', date: '2026-08-01', startAt: '10:00', endAt: '12:30', status: AvailabilityStatus.AVAILABLE,
}

describe('订单领域规则', () => {
  it('确认订单时原子占用档期', () => {
    const result = confirmOrderWithSlot(order, slot, '2026-07-27T01:00:00.000Z')
    expect(result.order.status).toBe(OrderStatus.CONFIRMED)
    expect(result.slot.status).toBe(AvailabilityStatus.BOOKED)
    expect(result.slot.orderId).toBe(order.id)
  })

  it('重复占用同一档期返回冲突', () => {
    const booked = { ...slot, status: AvailabilityStatus.BOOKED }
    expect(() => confirmOrderWithSlot(order, booked, '2026-07-27T01:00:00.000Z')).toThrow(DomainError)
  })

  it('取消确认订单释放对应档期', () => {
    const confirmed = { ...order, status: OrderStatus.CONFIRMED }
    const booked = { ...slot, status: AvailabilityStatus.BOOKED, orderId: order.id }
    const result = cancelOrderWithSlot(confirmed, booked, '行程变化', '2026-07-27T02:00:00.000Z')
    expect(result.order.status).toBe(OrderStatus.CANCELLED)
    expect(result.slot.status).toBe(AvailabilityStatus.AVAILABLE)
    expect(result.slot.orderId).toBeUndefined()
  })

  it('拒绝非法跳转并允许模拟定金', () => {
    expect(() => transitionOrder(order, OrderStatus.CLOSED, 'now')).toThrow(DomainError)
    const paid = simulateDeposit({ ...order, status: OrderStatus.CONFIRMED }, 'now')
    expect(paid.paymentMockStatus).toBe(PaymentMockStatus.DEPOSIT_SIMULATED)
  })
})

describe('风险检测与价格', () => {
  it('联系方式和外链只产生风险标记', () => {
    expect(detectTextRisk('加我 vx: aphro_2026，详情 https://example.com')).toEqual([
      RiskFlag.CONTACT_INFO,
      RiskFlag.EXTERNAL_LINK,
    ])
  })

  it('模拟定金为预估总价的 10%', () => {
    expect(calculatePricing(298, 50).mockDeposit).toBe(34.8)
  })
})


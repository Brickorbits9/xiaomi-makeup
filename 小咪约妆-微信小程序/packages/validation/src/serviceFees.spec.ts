import { describe, expect, it } from 'vitest'
import { calculateServiceFees, createBookingFeeSnapshot, createServiceFeeEstimate, SERVICE_FEE_RULE, servicePriceToCents } from './serviceFees'

describe('双边成交服务费', () =>
{
  it('200元基价分别收取5%，消费者应付210，化妆师所得190', () =>
  {
    expect(calculateServiceFees(20000)).toMatchObject(
    {
      baseAmountCents: 20000,
      consumerFeeCents: 1000,
      artistFeeCents: 1000,
      consumerPayableCents: 21000,
      artistReceivableCents: 19000,
      platformFeeCents: 2000,
    })
  })

  it('以整单基价计算，两边分别四舍五入到分，账目恒等', () =>
  {
    expect(calculateServiceFees(10)).toMatchObject({ consumerFeeCents: 1, artistFeeCents: 1 })
    for (const cents of [0, 1, 9, 10, 11, 101, 19999, 1000000000])
    {
      const fees = calculateServiceFees(cents)
      expect(fees.consumerPayableCents - fees.artistReceivableCents).toBe(fees.platformFeeCents)
      expect(Number.isSafeInteger(fees.consumerFeeCents)).toBe(true)
    }
  })

  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER])('拒绝非法分金额%s', (amount) =>
  {
    expect(() => calculateServiceFees(amount)).toThrow('整数分')
  })

  it('按人服务先合计再收服务费，非按人多人订单不猜测总价', () =>
  {
    expect(createServiceFeeEstimate({ referencePrice: 100, priceUnit: '人' }, 2)).toMatchObject(
    {
      basis: 'REFERENCE_ONLY',
      quantity: 2,
      breakdown: { baseAmountCents: 20000, consumerPayableCents: 21000 },
    })
    expect(createServiceFeeEstimate({ referencePrice: 200, priceUnit: '次' }, 1)?.breakdown.baseAmountCents).toBe(20000)
    expect(createServiceFeeEstimate({ referencePrice: 200, priceUnit: '次' }, 2)).toBeNull()
    expect(createServiceFeeEstimate({ referencePrice: 200, priceUnit: '人起' }, 2)).toBeNull()
    expect(createServiceFeeEstimate({ referencePrice: 0, priceUnit: '人' }, 1)).toBeNull()
    expect(createServiceFeeEstimate({ referencePrice: 19.995, priceUnit: '人' }, 1)).toBeNull()
  })

  it('金额转换容忍二进制小数误差，保留规则快照且不标记付款', () =>
  {
    expect(servicePriceToCents(19.9)).toBe(1990)
    expect(() => servicePriceToCents(19.995)).toThrow('两位小数')
    const snapshot = createBookingFeeSnapshot({ referencePrice: 200, priceUnit: '人' }, 1)
    expect(snapshot.paymentStatus).toBe('NOT_ENABLED')
    expect(snapshot.feeRule).toEqual(SERVICE_FEE_RULE)
    expect(snapshot.feeRule).not.toBe(SERVICE_FEE_RULE)
    expect(snapshot.feeEstimate?.breakdown.rule).not.toBe(SERVICE_FEE_RULE)
  })
})

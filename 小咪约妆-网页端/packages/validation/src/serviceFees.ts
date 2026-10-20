import type { Booking, ServiceFeeBreakdown, ServiceFeeEstimate, ServiceFeeRule, ServiceItem } from '@makeup-tool/contracts'

export const SERVICE_FEE_RULE: Readonly<ServiceFeeRule> = Object.freeze(
{
  version: 'campus-20261019',
  currency: 'CNY',
  consumerRateBps: 500,
  artistRateBps: 500,
})

export const MAX_SERVICE_BASE_CENTS = 1_000_000_000

export function servicePriceToCents(value: number): number
{
  const cents = Math.round(value * 100)
  if (!Number.isFinite(value) || value < 0 || value > 100000 || Math.abs(value * 100 - cents) > 0.000001)
  {
    throw new Error('服务价格须为0至100000元，最多保留两位小数')
  }
  return cents
}

function validateCents(value: number): void
{
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_SERVICE_BASE_CENTS)
  {
    throw new Error('服务基价须为有效的整数分金额')
  }
}

export function calculateServiceFees(baseAmountCents: number, rule: ServiceFeeRule = SERVICE_FEE_RULE): ServiceFeeBreakdown
{
  validateCents(baseAmountCents)
  if (!rule.version || rule.currency !== 'CNY' || ![rule.consumerRateBps, rule.artistRateBps].every((rate) => Number.isInteger(rate) && rate >= 0 && rate <= 10000))
  {
    throw new Error('服务费规则不正确')
  }
  const consumerFeeCents = Math.floor((baseAmountCents * rule.consumerRateBps + 5000) / 10000)
  const artistFeeCents = Math.floor((baseAmountCents * rule.artistRateBps + 5000) / 10000)
  return {
    rule: { ...rule },
    baseAmountCents,
    consumerFeeCents,
    artistFeeCents,
    consumerPayableCents: baseAmountCents + consumerFeeCents,
    artistReceivableCents: baseAmountCents - artistFeeCents,
    platformFeeCents: consumerFeeCents + artistFeeCents,
  }
}

export function createServiceFeeEstimate(service: Pick<ServiceItem, 'referencePrice' | 'priceUnit'>, people: number): ServiceFeeEstimate | null
{
  if (!Number.isInteger(people) || people < 1 || people > 100) return null
  const priceUnit = service.priceUnit.trim()
  const perPerson = /^(?:人|位|每人|每位|元\/人|元\/位|\/人|\/位)$/.test(priceUnit)
  const singleService = /^(?:次|单|场|套)$/.test(priceUnit)
  if (!perPerson && !(people === 1 && singleService)) return null
  let unitPriceCents: number
  try
  {
    unitPriceCents = servicePriceToCents(service.referencePrice)
  }
  catch
  {
    return null
  }
  if (unitPriceCents === 0) return null
  const quantity = perPerson ? people : 1
  return {
    basis: 'REFERENCE_ONLY',
    unitPriceCents,
    priceUnit,
    quantity,
    breakdown: calculateServiceFees(unitPriceCents * quantity),
  }
}

export function createBookingFeeSnapshot(service: Pick<ServiceItem, 'referencePrice' | 'priceUnit'>, people: number): Pick<Booking, 'feeRule' | 'feeEstimate' | 'paymentStatus'>
{
  return {
    feeRule: { ...SERVICE_FEE_RULE },
    feeEstimate: createServiceFeeEstimate(service, people),
    paymentStatus: 'NOT_ENABLED',
  }
}

export function formatServiceFeeAmount(cents: number): string
{
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('金额不正确')
  return (cents / 100).toFixed(2)
}

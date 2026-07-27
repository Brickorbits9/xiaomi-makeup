import { OrderStatus, PaymentMockStatus, VerificationStatus } from '@aphro/contracts'

export function currency(value: number): string {
  return `¥${Number.isInteger(value) ? value : value.toFixed(2)}`
}

export function shortDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return date
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][parsed.getDay()]
  return `${parsed.getMonth() + 1}月${parsed.getDate()}日 ${week ?? ''}`
}

export const orderStatusLabel: Record<OrderStatus, string> = {
  [OrderStatus.DRAFT]: '草稿', [OrderStatus.PENDING]: '待确认', [OrderStatus.CONFIRMED]: '已确认',
  [OrderStatus.IN_SERVICE]: '服务中', [OrderStatus.COMPLETED]: '待评价', [OrderStatus.CLOSED]: '已完成',
  [OrderStatus.CANCELLED]: '已取消',
}

export const paymentStatusLabel: Record<PaymentMockStatus, string> = {
  [PaymentMockStatus.NOT_STARTED]: '未模拟定金',
  [PaymentMockStatus.DEPOSIT_SIMULATED]: '已模拟定金',
  [PaymentMockStatus.REFUND_SIMULATED]: '已模拟退款',
}

export const verificationStatusLabel: Record<VerificationStatus, string> = {
  [VerificationStatus.DRAFT]: '资料草稿', [VerificationStatus.PENDING]: '审核中',
  [VerificationStatus.NEED_MORE_INFO]: '需补充材料', [VerificationStatus.APPROVED]: '已认证',
  [VerificationStatus.REJECTED]: '未通过', [VerificationStatus.SUSPENDED]: '已停用',
}

export function average(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((total, value) => total + value, 0) / values.length
}


export const dateTime = (value?: string) => value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
export const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 }).format(value)
export const roleLabel: Record<string, string> = { CONSUMER: '普通用户', ARTIST: '化妆师', ADMIN: '管理员' }
export const accountLabel: Record<string, string> = { NORMAL: '正常', FROZEN: '冻结', DEACTIVATED: '注销' }
export const reviewLabel: Record<string, string> = { PENDING: '审核中', APPROVED: '已通过', REJECTED: '已拒绝', RESOLVED: '已解决', IGNORED: '已忽略' }
export const serviceLabel: Record<string, string> = { WEDDING: '婚礼妆', PORTRAIT: '写真妆', DAILY: '日常妆', EVENT: '活动妆' }
export const reportReasonLabel: Record<string, string> = { SEXUAL_CONTENT: '色情内容', FALSE_INFORMATION: '虚假信息', STOLEN_WORK: '盗用作品', FRAUD: '诈骗', OTHER: '其他' }

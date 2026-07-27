import { ErrorCode, RiskFlag, type ArtistProfile, type Message, type Order } from '@aphro/contracts'
import { detectTextRisk } from '@aphro/validation'
import { add, findOne, getById, list } from '../../repositories/collections'
import { requireOrderParticipant, requireWritableOrder } from '../../shared/authorization'
import { AppError, createMain, currentUser, stringField } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  const user = await currentUser(); const orderId = stringField(payload, 'orderId'); const order = await getById<Order>('orders', orderId)
  const artist = await findOne<ArtistProfile>('artistProfiles', { id: order.artistId })
  requireOrderParticipant(order, user, artist)
  if (action === 'listMessages') return list<Message>('messages', { orderId }, Math.min(50, Number(payload.limit) || 30))
  if (action === 'sendMessage') {
    requireWritableOrder(order)
    const type = stringField(payload, 'type')
    if (!['TEXT', 'IMAGE'].includes(type)) throw new AppError(ErrorCode.VALIDATION_ERROR, '消息类型不支持')
    const content = stringField(payload, 'content')
    const riskFlags = type === 'TEXT' ? detectTextRisk(content) : payload.qrRisk === true ? [RiskFlag.QR_CODE] : []
    const id = await add('messages', { orderId, senderId: user.id, type, content, riskFlags, createdAt: new Date().toISOString() })
    return { id, riskFlags }
  }
  throw new Error(`Unknown message action: ${action}`)
})


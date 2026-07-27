import { ContentReviewStatus, ErrorCode, OrderStatus, type Order, type ReviewDimensions } from '@aphro/contracts'
import { findOne, getById, list } from '../../repositories/collections'
import { AppError, createMain, currentUser, db, stringField, type TransactionRef } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  if (action === 'createReview') {
    const user = await currentUser(); const orderId = stringField(payload, 'orderId'); const order = await getById<Order>('orders', orderId)
    if (order.consumerId !== user.id) throw new AppError(ErrorCode.PERMISSION_DENIED, '仅预约用户可评价')
    if (order.status !== OrderStatus.COMPLETED) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '订单尚未进入待评价状态')
    if (await findOne('reviews', { orderId })) throw new AppError(ErrorCode.ORDER_STATE_INVALID, '该订单已评价')
    const dimensions = payload.dimensions as ReviewDimensions
    const scores = dimensions ? Object.values(dimensions) : []
    if (scores.length !== 4 || scores.some((score) => !Number.isInteger(score) || score < 1 || score > 5)) throw new AppError(ErrorCode.VALIDATION_ERROR, '评分不正确')
    const reviewId = `review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await db.runTransaction(async (transaction: TransactionRef) => {
      await transaction.collection('reviews').doc(reviewId).set({ data: { id: reviewId, orderId, consumerId: user.id, artistId: order.artistId, dimensions, content: stringField(payload, 'content', false), media: [], status: ContentReviewStatus.APPROVED, createdAt: new Date().toISOString() } })
      await transaction.collection('orders').doc(orderId).update({ data: { status: OrderStatus.CLOSED, updatedAt: new Date().toISOString() } })
    })
    return { reviewId, orderStatus: OrderStatus.CLOSED }
  }
  if (action === 'listArtistReviews') return list('reviews', { artistId: stringField(payload, 'artistId'), status: ContentReviewStatus.APPROVED }, 30)
  throw new Error(`Unknown review action: ${action}`)
})


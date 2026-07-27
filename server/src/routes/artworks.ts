import { Router } from 'express'
import { isValidObjectId, type QueryFilter } from 'mongoose'
import { z } from 'zod'
import { AppError, asyncHandler, routeParam, sendData } from '../lib/http.js'
import { pageResult, pagination } from '../lib/pagination.js'
import { serializeArtwork, serializeComment } from '../lib/serialize.js'
import { parse } from '../lib/validation.js'
import { requireArtist, requireUser } from '../middleware/auth.js'
import { ArtworkModel, type IArtwork } from '../models/Artwork.js'
import { CommentModel, type IComment } from '../models/Comment.js'

const router = Router()
const artworkSchema = z.object({
  images: z.array(z.string().url()).min(1).max(9),
  description: z.string().trim().min(5).max(1000),
  price: z.coerce.number().min(0).max(999999),
  serviceType: z.enum(['WEDDING', 'PORTRAIT', 'DAILY', 'EVENT']),
})

router.get('/', asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IArtwork> = { status: 'APPROVED', deleted: false }
  if (typeof req.query.serviceType === 'string' && ['WEDDING', 'PORTRAIT', 'DAILY', 'EVENT'].includes(req.query.serviceType)) filter.serviceType = req.query.serviceType as IArtwork['serviceType']
  const [items, total] = await Promise.all([
    ArtworkModel.find(filter).populate('artistId', 'nickname avatar').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    ArtworkModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeArtwork), total, page, pageSize))
}))

router.get('/mine', requireArtist, asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = pagination(req)
  const filter = { artistId: req.auth!.subject }
  const [items, total] = await Promise.all([
    ArtworkModel.find(filter).sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    ArtworkModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeArtwork), total, page, pageSize))
}))

router.post('/', requireArtist, asyncHandler(async (req, res) => {
  const body = parse(artworkSchema, req.body)
  const artwork = await ArtworkModel.create({ ...body, artistId: req.auth!.subject, status: 'PENDING', deleted: false })
  sendData(res, serializeArtwork(artwork.toObject()), 201)
}))

router.get('/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const artwork = await ArtworkModel.findOne({ _id: id, status: 'APPROVED', deleted: false }).populate('artistId', 'nickname avatar').lean()
  if (!artwork) throw new AppError(404, 'NOT_FOUND', '作品不存在或已下架')
  sendData(res, serializeArtwork(artwork))
}))

router.get('/:id/comments', asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const { page, pageSize, skip } = pagination(req)
  const filter: QueryFilter<IComment> = { artworkId: id, deleted: false }
  const [items, total] = await Promise.all([
    CommentModel.find(filter).populate('userId', 'nickname avatar').sort({ createdTime: -1 }).skip(skip).limit(pageSize).lean(),
    CommentModel.countDocuments(filter),
  ])
  sendData(res, pageResult(items.map(serializeComment), total, page, pageSize))
}))

router.post('/:id/comments', requireUser, asyncHandler(async (req, res) => {
  const id = routeParam(req, 'id')
  if (!isValidObjectId(id)) throw new AppError(404, 'NOT_FOUND', '作品不存在')
  const body = parse(z.object({ content: z.string().trim().min(1).max(500) }), req.body)
  const exists = await ArtworkModel.exists({ _id: id, status: 'APPROVED', deleted: false })
  if (!exists) throw new AppError(404, 'NOT_FOUND', '作品不存在或已下架')
  const comment = await CommentModel.create({ artworkId: id, userId: req.auth!.subject, content: body.content })
  sendData(res, serializeComment(comment.toObject()), 201)
}))

export default router

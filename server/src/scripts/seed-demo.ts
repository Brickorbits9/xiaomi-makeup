import bcrypt from 'bcryptjs'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { AdminModel, ArtistCertificationModel, ArtworkModel, UserModel } from '../models/index.js'

await connectDatabase()
try {
  const [consumer, artist] = await Promise.all([
    UserModel.findOneAndUpdate({ openid: 'demo-consumer' }, { $set: { nickname: '小咪', avatar: '', phone: '138****0001', role: 'CONSUMER', status: 'NORMAL' } }, { upsert: true, new: true }),
    UserModel.findOneAndUpdate({ openid: 'demo-artist' }, { $set: { nickname: 'Lin Studio', avatar: '', phone: '138****0002', role: 'ARTIST', status: 'NORMAL' } }, { upsert: true, new: true }),
  ])
  await ArtistCertificationModel.findOneAndUpdate(
    { userId: artist._id },
    { $set: { realName: '林妆造师', avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1', bio: '专注婚礼、写真与活动妆造，重视面部结构与整体气质表达。', bioDeleted: false, idCardImages: ['https://placehold.co/800x520?text=ID+Front', 'https://placehold.co/800x520?text=ID+Back'], certificateImages: ['https://placehold.co/800x520?text=Certificate'], portfolio: ['https://images.unsplash.com/photo-1529139574466-a303027c1d8b'], status: 'APPROVED' } },
    { upsert: true, new: true },
  )
  await ArtworkModel.findOneAndUpdate(
    { artistId: artist._id, description: /珍珠光感/ },
    { $set: { artistId: artist._id, images: ['https://images.unsplash.com/photo-1529139574466-a303027c1d8b'], description: '珍珠光感新娘妆，以克制高光和干净线条呈现温柔质感。', price: 1280, serviceType: 'WEDDING', status: 'APPROVED', deleted: false, reportCount: 0 } },
    { upsert: true, new: true },
  )
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 12) {
    await AdminModel.findOneAndUpdate({ username: 'admin' }, { $set: { passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12), status: 'ACTIVE' } }, { upsert: true })
  }
  console.log(`演示数据已写入：消费者 ${consumer.nickname}，化妆师 ${artist.nickname}。`)
} finally {
  await disconnectDatabase()
}

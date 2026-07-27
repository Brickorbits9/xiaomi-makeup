import bcrypt from 'bcryptjs'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { AdminModel } from '../models/Admin.js'

const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD

if (!password || password.length < 12 || password === 'change-this-before-seeding') {
  throw new Error('请先设置至少 12 位的 ADMIN_PASSWORD，再创建管理员')
}

await connectDatabase()
try {
  const passwordHash = await bcrypt.hash(password, 12)
  await AdminModel.findOneAndUpdate(
    { username },
    { $set: { passwordHash, status: 'ACTIVE' }, $setOnInsert: { username } },
    { upsert: true, new: true },
  )
  console.log(`管理员 ${username} 已创建或更新；密码仅保存在哈希中。`)
} finally {
  await disconnectDatabase()
}

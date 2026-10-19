import mongoose from 'mongoose'
import { env } from './env.js'
import { ClientRecordModel, NotificationModel, ReminderGrantModel, ScheduleSlotModel } from '../models/Portal.js'
import { UserModel } from '../models/User.js'

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true)
  await mongoose.connect(env.MONGODB_URI, { autoIndex: env.NODE_ENV !== 'production' })
  // These unique indexes are correctness barriers and cannot depend on development autoIndex.
  await Promise.all([UserModel.createIndexes(), ScheduleSlotModel.createIndexes(), ClientRecordModel.createIndexes(), NotificationModel.createIndexes(), ReminderGrantModel.createIndexes()])
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect()
}

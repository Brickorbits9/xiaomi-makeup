import { connectDatabase, disconnectDatabase } from './config/database.js'
import { env } from './config/env.js'
import { createApp } from './app.js'
import { startReminderWorker } from './services/reminders.js'
await connectDatabase()
const server = createApp().listen(env.PORT, () => console.log(`小咪约妆 API 已启动：http://localhost:${env.PORT}`))
const stopReminders = startReminderWorker()
async function shutdown(signal: string) { stopReminders(); console.log(`${signal}：正在安全关闭小咪约妆 API`); server.close(async () => { await disconnectDatabase(); process.exit(0) }) }
process.on('SIGTERM', () => { void shutdown('SIGTERM') }); process.on('SIGINT', () => { void shutdown('SIGINT') })

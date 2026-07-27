import { createServer } from 'node:http'
import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { env } from './config/env.js'

await connectDatabase()
const server = createServer(createApp())
server.listen(env.PORT, () => console.log(`Aphro API 已启动：http://localhost:${env.PORT}`))

async function shutdown(signal: string): Promise<void> {
  console.log(`${signal}：正在安全关闭 Aphro API`)
  server.close(async () => {
    await disconnectDatabase()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

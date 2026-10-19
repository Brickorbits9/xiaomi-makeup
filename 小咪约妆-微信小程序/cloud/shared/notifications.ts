import { randomUUID } from 'node:crypto'
import { type PlatformNotification } from '@makeup-tool/contracts'
import { type TransactionRef } from './runtime'

export async function notify(transaction: TransactionRef, input: Omit<PlatformNotification, 'id' | 'createdAt'>, id = `notice-${randomUUID()}`): Promise<void> {
  await transaction.collection('notifications').doc(id).set({ data: { ...input, id, createdAt: new Date().toISOString() } })
}

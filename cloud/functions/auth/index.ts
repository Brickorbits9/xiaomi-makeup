import { UserRole, type User } from '@aphro/contracts'
import { add, findOne } from '../../repositories/collections'
import { createMain, db, stringField, wxContext } from '../../shared/runtime'

export const main = createMain(async (action, payload) => {
  if (action !== 'loginOrCreateUser') throw new Error(`Unknown auth action: ${action}`)
  const { OPENID } = wxContext()
  const existing = await findOne<User>('users', { openIdRef: OPENID })
  if (existing) return existing
  const timestamp = new Date().toISOString()
  const user: User = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    nickname: stringField(payload, 'nickname', false) || 'Aphro 用户',
    avatar: stringField(payload, 'avatar', false),
    roles: [UserRole.CONSUMER],
    defaultAreaId: 'area-xiaoguwei', status: 'ACTIVE', privacyVersion: stringField(payload, 'privacyVersion', false) || '2026-07', createdAt: timestamp,
  }
  await add('users', { ...user, openIdRef: OPENID })
  await db.collection('auditLogs').add({ data: { actorId: user.id, action: 'USER_CREATED', targetType: 'user', targetId: user.id, reason: '微信首次登录', createdAt: timestamp } })
  return user
})


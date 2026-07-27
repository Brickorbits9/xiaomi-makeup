# MongoDB 数据设计

服务端使用 Mongoose。所有业务文档关闭 `__v`，时间字段统一为 `createdTime` / `updatedTime`。

| 集合 | 核心字段 | 约束 / 索引 |
|---|---|---|
| `users` | `openid`, `nickname`, `avatar`, `phone`, `role`, `status`, `createdTime`, `deletedAt` | `openid` 唯一；`role`、`status`、`createdTime` 索引 |
| `artistcertifications` | `userId`, `realName`, `avatar`, `bio`, `idCardImages[]`, `certificateImages[]`, `portfolio[]`, `status`, `rejectReason` | `userId` 唯一；`status + createdTime` 索引 |
| `artworks` | `artistId`, `images[]`, `description`, `price`, `serviceType`, `status`, `deleted`, `reportCount` | 公开查询与化妆师作品列表复合索引 |
| `comments` | `artworkId`, `userId`, `content`, `deleted`, `reportCount` | `artworkId + deleted + createdTime` 索引 |
| `reports` | `reportUser`, `targetType`, `targetId`, `reason`, `status`, `createdTime` | 同一用户对同一目标唯一；处理队列索引 |
| `admins` | `username`, `passwordHash`, `status`, `lastLoginAt` | `username` 唯一；密码字段默认不查询 |
| `systemsettings` | `key`, `value`, `description`, `updatedBy` | `key` 唯一 |
| `auditlogs` | `adminId`, `action`, `targetType`, `targetId`, `before`, `after`, `reason` | 管理员和时间索引；只追加 |

## 状态枚举

- 用户角色：`CONSUMER`、`ARTIST`、`ADMIN`。
- 账号状态：`NORMAL`、`FROZEN`、`DEACTIVATED`。
- 认证/作品审核：`PENDING`、`APPROVED`、`REJECTED`。
- 举报：`PENDING`、`RESOLVED`、`IGNORED`。
- 服务类型：`WEDDING`、`PORTRAIT`、`DAILY`、`EVENT`。
- 举报原因：`SEXUAL_CONTENT`、`FALSE_INFORMATION`、`STOLEN_WORK`、`FRAUD`、`OTHER`。

## 删除策略

- 账号“删除”是软注销：`status=DEACTIVATED` 并记录 `deletedAt`。
- 作品与评论使用 `deleted=true`；用户介绍使用认证记录的 `bioDeleted=true`。
- 恢复只反转对应删除标记。每次管理操作写入 `auditlogs`。

## 隐私与生产要求

MVP 的本地上传适合内测，不适合真实身份证长期存储。生产环境应使用私有对象存储、服务端加密、最短保留期、访问日志与签名 URL；管理员列表不应直接获得永久公开的身份证链接。

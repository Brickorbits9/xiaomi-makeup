# 小咪约妆数据字典

时间统一使用 ISO 8601；Express/Mongoose 库中映射为 `Date`，API 输出为字符串。CloudBase 文档同时保存稳定业务 `id`，便于双后端共享 DTO。

## 当前集合

| 集合 | 关键字段 | 说明与索引 |
|---|---|---|
| `users` | `openid`, `role`, `status`, `phone`, `phoneVerifiedAt`（REST）/`phoneBoundAt`（云）、`personalProfile?`, `lastLoginAt`, `createdAt` | 角色 `CONSUMER/PUBLISHER/ADMIN`；服务端验证微信手机号，只向账号页/团队目录输出绑定状态与掩码；一个验证手机号绑定一个账户；个人资料仅本人会话返回 |
| `artistProfiles` | `userId`, `displayName`, `avatar`, `bio`, `areaIds[]`, `styles[]`, `scenes[]`, `referencePrice`, `rating?`, `services[]`, `serviceNotes`, `contacts`, `status`, `disabled`, `isDemo` | `userId` 唯一；公开查询索引 `status + disabled + updatedAt`；`rating` 当前仅用于明确标注的演示展示，不是用户评价系统 |
| `works` | `artistId`, `image`, `title`, `description`, `tags[]`, `style`, `scene`, `areaId`, `referencePrice`, `favoriteCount?`, `status`, `rightsConfirmed`, `isDemo` | 索引 `status + areaId + createdAt`；删除为 `DISABLED`；`favoriteCount` 为可选展示基数，当前不回写游客本地收藏 |
| `feedbackReports` | `targetType`, `targetId`, `reason`, `description`, `status`, `handledReason`, `handledBy` | 索引 `status + createdAt`；允许游客提交，不保存游客账户标识 |
| `appConfig` | `defaultAreaId`, `areas[]`, `styleTags[]`, `sceneTags[]`, `priceRanges[]`, `supportNotice` | 单例主键/键 `main` |
| `moderationActions` | `adminUserId`, `action`, `targetType`, `targetId`, `reason`, `createdAt` | 只追加审计记录，索引 `adminUserId + createdAt` |

## 三端新增持久数据

| 业务 | 集合 | 访问边界 |
|---|---|---|
| 预约 | `bookings` | 仅本人消费者视图或本人化妆师视图；联系人来自已验证手机号，费用为服务快照参考价 |
| 不接约时段 | `availabilityBlocks` | 本人管理；公开日历只返回占用起止与通用文案 |
| 冲突保护 | REST `scheduleSlots` / 云 `scheduleDays` | 服务端事务维护，客户端不可读写；相邻时段不冲突 |
| 客户档案 | `clientRecords` | 仅所属化妆师访问；显式授权，从预约导入需已确认/已完成且授权，按所属人和来源预约去重 |
| 通知 | `notifications` | 仅收件人读与标为已读 |
| 活动广告 | `campaigns` | 团队编辑；公开只读已发布且未过期活动，赞助内容带标识，资源邀请不自动锁定档期 |
| 提醒授权/发送 | `reminderGrants` / `reminderDeliveries` | 每个预约参与者主动授权；服务端避免重复外部推送 |
| 云手机绑定 | `phoneBindings` | 哈希键控制验证手机号唯一性，客户端不可访问 |

完整字段以共享contracts为准，部署集合及索引见cloud/README.md和[三端部署说明](三端功能与部署说明.md)。账号停用保留已有预约，恢复的主页回到草稿重新审核。

## 可选 AI 额度集合

云模式启用真实 AI 前另建 `assistantUsage`：仅保存 UTC 日期 `day` 和调用 `count`。ID 为 `global-<day>` 或 `visitor-<day>-<OPENID的SHA256>`，不保存原 openid、需求文字或联系方式；日额度与匹配反馈无关。访问者/全局额度通过事务同时预扣，失败或超时也计数。集合拒绝客户端读写，day 升序索引用于运维维护。当前没有自动 TTL 删除，建议运维维护 30 天保留期。

## 内嵌字段

`users.personalProfile`：`nickname`（2—20 个 Unicode 字符）、`avatar`（内置头像或项目受信任上传路径）、`bio`（不超过 80 个字符）、`updatedAt`（服务端生成）。该字段可选，旧账户无需迁移即可使用默认头像和昵称。三个角色均可保存本人资料，须已登录、绑定手机号且账户可用；不更新 `artistProfiles`，不输出到公开目录或团队账户列表，不新增集合与索引。demo 按本机演示账户保存，不代表云端或跨设备同步。

`artistProfiles.contacts`：

| 字段 | 含义 |
|---|---|
| `wechatId` / `phone` | 发布者填写的原始值，仅受保护接口可读 |
| `showWechat` / `showPhone` | 发布者主动开启的公开开关 |
| `contactConsentAt` | 本人授权确认时间；缺失时任何联系方式都不公开 |
| `contactUpdatedAt` | 最近更新联系设置的时间 |

公开目录返回独立 `publicContact`，同时将原始 `contacts` 清空。电话还需通过中国大陆手机号格式校验。

`artistProfiles.services[]`：`id`, `name`, `description`, `referencePrice`, `priceUnit`；新增可选 `durationMinutes`、`inclusions[]`、`supportsOnSite`、`maxPeople`。未提供字段表示未知，不能当作不支持或已保证。价格均为参考信息，不表示订单或交易承诺。

`MakeupDemand` 包含地区、场景、风格、每人预算、人数、日期/完成时间、发型与上门需求、补充说明。`MatchCandidate` 包含化妆师/服务/示例作品 ID、参考价格、匹配原因、待确认事项、分数及策略版本。匹配分数用于候选比较，不是用户评分。

`MatchFeedback` 包含设备本地会话、候选、需求签名、合适/不合适/联系意向与原因；仅用于本地偏好和汇总，不建云集合、不保存游客微信身份。联系意向不是已咨询或预约结果。当前需求、收藏与反馈不跨设备同步，用户可清除匹配反馈。

游客收藏不创建数据库集合。当前设备只保存作品 ID 列表，缓存键为 `makeup-tool-favorites-v1`；升级时不读取旧产品收藏关系，避免把未知语义的数据映射到新作品。

## 状态

- 资料/作品：`DRAFT → PENDING → APPROVED | REJECTED`；管理员可将作品置为 `HIDDEN`，发布者删除或账号停用使用 `DISABLED`。
- 举报：`PENDING → RESOLVED | IGNORED`。
- 账号：`ACTIVE | DISABLED`。兼容读取旧 `NORMAL/FROZEN/DEACTIVATED`，但新写入不再产生这些状态。

## 公开条件

```text
资料：status=APPROVED 且 disabled=false
作品：status=APPROVED 且 rightsConfirmed=true 且所属资料公开
联系方式：资料公开 且 contactConsentAt 存在 且对应 show 开关开启 且值有效
```

## 旧集合

旧 `artistcertifications`、`artworks`、`comments`、`reports`、`admins`、`systemsettings`、`auditlogs` 及订单、消息、评价等集合不再由新入口读写，但不自动删除。旧模型文件仅为迁移取证保留，未从 `server/src/models/index.ts` 导出。处理流程见 [旧数据迁移说明](旧数据迁移说明.md)。

# CloudBase 初始化说明

更新：2026-10-09。当前为12个云函数；完整新集合、索引、手机绑定、预约事务和订阅提醒初始化参见 [cloud/README](../cloud/README.md) 及 [三端功能与部署说明](三端功能与部署说明.md)。以下基础目录配置继续适用，但还必须建立新增预约/日程锁/客户档案/通知/活动/手机绑定/提醒集合。需求匹配反馈仍保存在当前设备。

## 1. 环境与集合

在微信开发者工具的云开发控制台创建环境，记录环境 ID。创建 `users`、`artistProfiles`、`works`、`feedbackReports`、`appConfig`、`moderationActions`。启用 assistant 的真实 AI 请求前，还须创建 `assistantUsage`，应用相同的拒绝客户端直读直写规则。不要删除旧集合或同环境用户数据，迁移须先备份。

## 2. 数据库与存储权限

所有集合配置“客户端不可直接读、不可直接写”，云函数使用服务端 SDK。将 [deny-direct 规则模板](../cloud/database.rules.deny-direct.json) 逐集合应用：

```json
{ "read": false, "write": false }
```

公开目录也不要开放客户端直读，否则绕过联系方式脱敏。云存储权限单独配置：未登录和停用账户不能上传；明确文件公开/删除与容量规则。数据库规则文件不等于存储规则已经配置。

## 3. 索引

按 [database.indexes.json](../cloud/database.indexes.json) 建立 users.openid 唯一索引和资料、作品、反馈、审计查询索引。artistProfiles.userId 应确保一个账户只有一份资料；生产环境需检查实际控制台索引与重复数据。

## 4. 构建与部署

执行 `pnpm build:cloud`，将 `cloud/dist/` 中 auth、public、publisher、feedback、admin、assistant 六个目录分别部署为同名 Node.js 云函数，并安装其产物声明的依赖。

全部 12 个云函数配置同一份 `ADMIN_PHONES`，清空旧 `ADMIN_OPENIDS`，修改后重新部署；管理员必须先完成微信手机号授权核验。assistant 配置服务端专用 `DEEPSEEK_API_KEY` 及 `.env.example` 所列 AI 参数，并确认函数可访问配置的 HTTPS 模型服务。缺少 AI 配置时保持规则解析，不能报告 AI 调用成功。真实 openid/key 不能进入源码、客户端或公开日志。

## AI 调用额度

云模式在 `parse`、`useAi=true` 且 AI 已配置时，通过事务预扣当日全局和访问者额度。`AI_DAILY_VISITOR_LIMIT` 默认 20（1—200），`AI_DAILY_GLOBAL_LIMIT` 默认 200（1—5000），非法配置回到默认。status、规则解析和未配置 AI 不访问额度集合。

`assistantUsage` 仅保存 UTC 日期 day 与 count，文档 ID 为 `global-<day>` 或 `visitor-<day>-<OPENID的SHA256>`，不存原始 openid、需求或联系方式。按 day 建升序索引，可由运维定期清理 30 天以前记录；代码未自动 TTL 清理。本轮未删除已有数据。

每次 AI 尝试预扣，失败或超时也计数。额度耗尽返回明确权限错误，客户端降级为规则，不继续发模型请求。

## 5. 初始化配置

至少确保 appConfig 存在 `_id=main`，否则公开目录无法运行。演示数据仅导入测试环境，步骤见 [种子说明](种子数据说明.md)。真实作品使用有效云 fileID/HTTPS 图片，不把演示图当作真实服务。

## 6. 小程序连接

私有 `.env` 设置 `VITE_DATA_MODE=cloud` 和 `VITE_CLOUDBASE_ENV_ID` 后重新构建。App 启动初始化 wx.cloud；游客读取 public，显式启用 AI 时调用 assistant，反馈调用 feedback；发布者点击登录后才调用受保护函数。

## 7. 真实验收

- 游客公开目录无私有 contacts、未授权联系或停用发布者。
- 新发布者首次登录无资料时可进入入驻表单，自己的作品列表返回空数组。
- 草稿可保存不完整资料，提交审核严格校验；payload 不能指定 owner/id/审核状态。
- 普通发布者不能读取管理员队列或执行审核。
- 白名单管理员可审核并产生审计记录。
- 旧 FROZEN/DEACTIVATED 与 DISABLED 账户不能登录自恢复。
- 上传、图片访问、复制与拨号在真机通过；AI 成功/超时/缺配置分别验证。

本地 mock、规则测试和构建不能替代上述云环境验收。

# CloudBase 初始化说明

> **网页交付更新：2026-10-13。** 网页端使用 14 个云函数、27 个集合及浏览器可信邮箱身份（手机号后续开通）。请先按 [网页上线与维护](web/上线与维护.md) 和 [完整集合／权限](../deploy/collections.json) 操作；本文微信相关章节是兼容参考，不作为浏览器配置步骤。

历史小程序说明（2026-10-09，原 12 个云函数）；完整新集合、索引、手机绑定、预约事务和订阅提醒初始化参见 [cloud/README](../cloud/README.md) 及 [三端功能与部署说明](三端功能与部署说明.md)。以下基础目录配置继续适用，但还必须建立新增预约/日程锁/客户档案/通知/活动/手机绑定/提醒集合。需求匹配反馈仍保存在当前设备。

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

执行 `pnpm build:cloud`；本网页副本须部署 `cloud/dist/` 的完整 14 个目录：auth、public、publisher、feedback、admin、assistant、booking、calendar、customer、notification、operations、reminder、analytics、favorites，安装产物声明依赖。旧版仅六个目录的步骤不适用于此交付。

网页邮箱首发在全部相关函数配置同一份私有 `ADMIN_WEB_UIDS`，从真实邮箱注册后的平台身份目录核对 UID 再加入；不依据输入邮箱或手机号授予权限。`ADMIN_PHONES`／`ADMIN_OPENIDS` 保留可信历史兼容，手机号登录当前关闭。assistant 配置服务端专用 `DEEPSEEK_API_KEY` 及 `.env.example` 所列 AI 参数，并确认函数可访问配置的 HTTPS 模型服务。缺少 AI 配置时保持规则解析，不能报告 AI 调用成功。真实 openid/key 不能进入源码、客户端或公开日志。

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

## 网页端初始化附录（2026-10-13）

当前网页必须创建 [deploy/collections.json](../deploy/collections.json) 中完整 **27 个集合**，逐集合应用拒绝客户端读写规则；同时配置 [云存储规则](../deploy/storage.rules.json)。[合并索引](../deploy/database.indexes.json) 覆盖原业务、网页账号／改绑／媒体／收藏与统计查询，不是 CLI 自动执行迁移。`webPhoneChanges.expiresAt` 只是 10 分钟交互凭证到期时间，未完成恢复记录不可按它设置自动 TTL 删除。

网页生产构建由 `pnpm build:web` 写入 `dist/web`，演示另写 `dist/web-demo`。复制 `.env.web.example` 为 `.env.web.local` 填公开云标识；DeepSeek、管理员白名单、统计 HMAC 等仅填写云函数私有变量。`pnpm prepare:deploy` 根据真实环境生成配置，普通事件函数用官方 `tcb fn deploy --all` 部署，不开放裸 HTTP。网站仅发布 `dist/web`。

网页邮箱 OTP 首发需上海环境、匹配版本认证、邮箱代发、安全来源及公开 Key。服务端验证运行时 UID 与 EMAIL 身份目录，还须正向已验证标识；缺标识默认拒绝。仅真实控制台确认仅 OTP 且关闭密码／免验证／不可信自定义登录、真 OTP 联调后，才可在全14函数启用私有 WEB_EMAIL_OTP_ONLY_CONFIRMED，明确未确认永远拒绝；`VITE_WEB_PHONE_LOGIN_ENABLED=false`。旧账号仅在同号已验证或受控核验后关联，不能凭输入旧手机接管。合并索引现44项，保留原43并新增 users.email 非唯一升序索引，emailBindings 保留确定性主键。号码改绑核验原账号并验证新号码，保持业务 ID；手机号管理员分支在改绑后按新号码重新核验；邮箱 UID 管理员按有效邮箱身份和私有 UID 白名单核验。云收藏属于登录账号，旧本地收藏只经本人确认导入。

网页摄像头需 HTTPS，默认端侧分析不传自拍；微信消息授权不能由浏览器替代，网页提供站内通知和 ICS。CloudBase 尚未开通、Cloudflare 尚未注册，真实环境、主体、邮件和密钥尚待配置；首发不依赖短信资质，完整准备与真实验收见 [上线待配置清单](web/上线待配置清单.md)、[上线与维护](web/上线与维护.md)。

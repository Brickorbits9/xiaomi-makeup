# 三端云函数部署与真实联调

> **网页端当前部署以本文末尾“网页端附录”和 [上线与维护](../docs/web/上线与维护.md) 为准。** 下列微信专属身份与订阅步骤仅供已有有效小程序兼容参考，不能用于当前浏览器或注销中的旧 AppID。网页集合与索引使用 `deploy/` 的完整清单。

本目录包括消费者、化妆师和管理团队共用的 CloudBase 后端。网页副本的 `build` 将生成 15 个独立云函数：auth、legal、public、publisher、feedback、admin、assistant、booking、calendar、customer、notification、operations、reminder、analytics、favorites。构建成功不等于线上部署成功；本轮没有使用真实小程序凭据、真实用户手机号或实际发送微信消息。

## 部署顺序

1. 在同一 CloudBase 环境创建集合：users、artistProfiles、works、appConfig、feedbackReports、moderationActions、assistantUsage、legalConsents、phoneBindings、bookings、scheduleDays、availabilityBlocks、clientRecords、notifications、campaigns、reminderGrants、reminderDeliveries。
2. 对每个集合应用 `database.rules.deny-direct.json`，禁止客户端直接读写。客户端只可通过云函数访问角色范围内的数据，客户档案、绑定手机号和消息授权不得开放直接查询。
3. 应用 `database.indexes.json`。`openid` 和 `artistProfiles.userId` 唯一索引应先处理历史重复记录再创建。`phoneBindings`、`scheduleDays`、提醒授权和发送状态通过确定性文档 ID 防止重复。
4. 上传 `dist` 中每个云函数，安装其服务器依赖。auth 的 config.json 声明 `phonenumber.getPhoneNumber`；reminder 声明 `subscribeMessage.send` 和每 10 分钟的定时器。
5. 初始化 appConfig、公开作品和资料。历史用户没有验证手机号时可登录并浏览，发布、预约、客户档案和管理操作须先通过微信手机号授权。公开文字举报继续允许游客提交，仅保存待审核反馈；举报入口不提供私有数据查询或举报队列读取。

## 法律授权部署

`legal` 云函数提供服务主体公示、本人协议确认及撤回接口。必须与其他业务函数一并部署，并预先创建 `legalConsents` 集合、应用 `database.indexes.json` 中的对应索引；该集合沿用 `database.rules.deny-direct.json`，禁止客户端直接读取或写入。账号只能经云函数访问本人的记录，预约凭证由服务端在同一事务中绑定。

在相关云函数配置同一组真实服务端信息：`LEGAL_OPERATOR_NAME`、`LEGAL_CONTACT`。远程AI还须配置并核实 `LEGAL_AI_PROVIDER_NAME`、`LEGAL_AI_PROVIDER_CONTACT`、`LEGAL_AI_DATA_REGION` 及实际模型端点。名称、联系方式留空时，面部分析授权、新预约及接约保持关闭；远程AI信息不完整时不发送远程请求。本机演示记录不作为正式凭证。

目标服务仅面向年满18周岁的用户，成年勾选属于本人声明，不代表实名年龄核验。消费者与化妆师分别确认本次预约；撤回不自动删除依法应保存的历史记录。生产保存期限、个人信息权利请求、投诉受理和账号注册所需的运营及身份服务商公示，须在正式开放前落实。构建或示例配置检查不代表已发布或完成这些经营条件。

## 身份、预约与数据隔离

- auth 读取微信云函数上下文中的真实 OPENID；不会使用调用参数中的 openid、手机号或 phoneBound 标记。`bindPhone` 只接受微信按钮回调的 code，在服务端交换手机号，并核对返回水印的 AppID（如果返回水印且运行上下文有 AppID）。手机号只存于私有账号记录，对页面返回脱敏号码。相同手机号无法绑定多个微信账号。
- 管理身份使用服务端 `ADMIN_PHONES` 白名单，必须先通过微信手机号授权核验；手工输入号码、客户端身份和历史 ADMIN 字段都不授予管理权限。所有已部署云函数须配置一致白名单，每次私有请求重新核验，改绑或移出白名单后撤销权限。`ADMIN_OPENIDS` 仅在手机号白名单为空时兼容旧部署，仍要求真实微信身份和已验证手机号。消费者可以申请化妆师身份，实际公开资料和作品仍需人工审核；切换端口不能越权查看他人的私有记录，管理身份不随消费者/化妆师选择而降级。部署和真实号码验收见 [登录与管理员部署说明](../docs/小咪约妆_登录与管理员部署说明.md)。
- 新预约记录已沟通确认、档案授权、服务/价格快照、联系人和具体时间。申请和确认均占用时段。所有申请和停约块通过同一个化妆师当天事务文档防止并发重叠。开始时间、结束时间按 UTC+8 显示，15 分钟间隔、同日、不超过 8 小时。
- 未确认申请将在创建后 24 小时或开始时（以较早者为准）自动关闭，状态记为未接约（DECLINED）。相关预约/日历访问和定时器都会执行过期清理；清理释放时段并生成双方站内通知。
- 消费者日历只返回占用时间和“已预约/暂不接约”，不返回客户姓名、电话或停约私人备注。化妆师自有日历不传 artistId，返回本人停约块的原始备注；收到的预约从独立的本人预约列表读取，避免把预约占用块重复当成可删停约块。客户档案只允许归属化妆师读取、修改和删除。从预约建立档案须已确认或已完成且有该预约明确授权，使用确定性文档 ID 将同一预约重复保存合并为一条档案。手工档案须确认已取得客户授权。
- 账号停用立即使公开目录过滤该账号，并禁止账号继续执行操作。已经存在的申请、确认预约和时段锁保持原状；平台不会因停用账号而批量取消已确认的服务。仍正常的消费者可按预约规则主动取消，未确认申请仍按原 24 小时期限自动关闭。管理团队应主动核查存量服务并与双方沟通。恢复账号后主页回到草稿，须重新审核公开；不会自动恢复公开状态。风险标签仅为人工核查线索，不自动判断欺诈或自动封禁。
- 活动和广告保存为运营记录；付费合作须标记赞助方。调配列表只接受审核通过、手机号已验证且地区匹配的化妆师；资源邀请并不替代双方确认预约或锁定档期。

## 真实微信订阅提醒

设置以下服务端环境变量（与 REST 后端相同）：

```text
WECHAT_SUBSCRIBE_TEMPLATE_ID=在微信公众平台申请的模板 ID
WECHAT_SUBSCRIBE_TEMPLATE_FIELDS={"thing1":"title","time2":"time","thing3":"location","thing4":"remark"}
WECHAT_MINIPROGRAM_STATE=developer
REMINDER_LEAD_HOURS=24
```

字段编号必须与实际模板一致。映射仅接受 `thingN` 和 `timeN`，并要求 time 字段映射到 time；缺少、错误或不支持的配置会关闭真实推送入口，站内消息仍可使用。提前提醒小时数接受 1 至 72，未配置或越界时使用 24 小时。上线后将小程序状态改为 formal。

前端在用户主动操作时调用 wx.requestSubscribeMessage，获授权后使用 `notification:subscribe {bookingId, accepted:true}` 为本人参与的预约记录一次授权；accepted:false 移除该预约在本平台服务端的提醒授权记录。消费者和化妆师需分别授权，不能由管理团队替他们开启。微信平台仍会检查是否真实授权和可用次数；客户端自报 accepted 不可绕过微信服务端验证。

reminder 的定时入口仅信任 cloud.getWXContext().SOURCE 为 wx_trigger，事件参数中的 Source 或 Type 不授予权限。手工执行必须是手机号已验证的管理员。确认预约将在开始前指定小时数产生站内提醒；实际推送只针对有模板授权的参与人。发送记录采用事务预占，防止多个定时器重复发送，只有微信接口明确成功才扣减授权次数。失败或网络结果不明确记为 FAILED，不自动重复；需要运营核查发送状态后再处理，避免重复打扰。不要手工删除 SENDING/SENT 记录重试。

来源参考：[CloudBase 云函数身份传递说明](https://docs.cloudbase.net/recipes/add-cloud-function-wechat-miniprogram)、[CloudBase 订阅消息服务端示例](https://docs.cloudbase.net/recipes/add-subscribe-message-cloud-function)。微信开放文档部分页面在本次浏览环境无法加载，因此仍须在真实开发者工具核验当前主体的手机号权限、模板编号、云调用权限和定时来源。

## 上线前实际验收

用三个真实测试身份验证手机号授权、重复号码提示、消费者预约、化妆师接约/拒绝、并发冲突、取消和过期释放、客户档案隔离、双方站内通知及各自订阅提醒。检查真实云数据库的事务失败是否回滚和定时器日志。违规监管以人工审核为基础，本轮关键词线索不能替代微信内容安全能力、图片审核及人工值守。

## 网页端附录（2026-10-13）

网页副本通过 CloudBase Web SDK v3 的可信平台会话调用普通事件云函数。匿名会话仅用于公开浏览；手机 OTP 的号码归属由服务端身份目录验证，再将 UID 关联到原业务账户。不是客户端输入 openid、手机号或 role 就信任。原微信手机号唯一匹配时保留业务 ID，冲突须人工核验；真实手机号改绑保留资料、预约与云收藏，管理员权限按新号码重新计算。

- 使用独立上海环境，开启匹配版本的匿名和手机号登录、安全域名及短信能力；不复用注销中的旧 AppID。
- 按 [28 集合清单](../deploy/collections.json)、[完整索引](../deploy/database.indexes.json) 初始化，全部数据库和 [云存储](../deploy/storage.rules.json) 拒绝客户端直读写。新增网页身份、换绑恢复、媒体授权、云收藏及 5 个统计集合，原 16 集合继续保留。
- `pnpm build:cloud` 生成原 12 加 legal、analytics、favorites 共 15 函数；`pnpm prepare:deploy` 生成环境配置。使用 `pnpm prepare:deploy --example` 只生成公开示例，不读取私有环境文件或改写本机正式配置。没有真实环境只生成示例，不代表完成部署。
- 所有业务仅通过 SDK 调用；不开放裸 HTTP 网关，不信任参数中的平台身份或触发来源。图片由服务端校验、上传和按权限签发短时 URL。
- auth、booking、analytics 配置同一私有 `ANALYTICS_HASH_SECRET`；assistant 的 DeepSeek 密钥只存私有环境。管理员白名单对全部函数保持一致。
- 注册和预约统计在主业务成功后尽力写入，统计故障不撤销预约；禁止客户端伪造业务事件。浏览统计只含允许的页面和来源标签，不采集自拍、偏好、电话或完整 URL。
- 网页提醒使用站内消息和用户导入的 ICS。有效小程序的旧订阅能力保留兼容，网页不伪报订阅成功。

完整部署命令、真实云端验收、备份恢复和费用告警见 [上线与维护](../docs/web/上线与维护.md)，缺少的主体／短信／域名／密钥见 [待配置清单](../docs/web/上线待配置清单.md)。本地构建及测试结果不能替代真实短信、跨设备和公网验收。

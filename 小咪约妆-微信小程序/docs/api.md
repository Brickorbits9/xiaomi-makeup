# 小咪约妆接口

## 统一响应

Express 成功：`{ "success": true, "data": ..., "requestId": "..." }`；失败：`{ "success": false, "error": { "code": "...", "message": "..." }, "requestId": "..." }`。

CloudBase 调用格式为 `{ action, payload }`，返回 `{ ok, data|error, requestId }`。公共 DTO 与枚举位于 `packages/contracts/src/index.ts`。

## Express REST API

更新：2026-10-09。基地址：`/api`。CloudBase 与 REST 使用相同业务 DTO，但保留各自响应包装。新增三端的完整接口表、权限及请求体见 [三端功能与部署说明](三端功能与部署说明.md)。

需求助手支持 `GET /assistant/status`（只返回 configured/mode，不返回凭证）和 `POST /assistant/parse`（公开、限流）。请求为 `{ text, config: { areas, styleTags, sceneTags }, useAi }`，text 为 1—500 字，选项须来自当前目录。返回 `DemandParseResult`：`demand`、`source=rules|ai`、`questions` 与可选 `notice`。仅 `useAi=true` 且服务已配置时发送模型请求；失败回退规则时仍显示 `source=rules`。

CloudBase 对应 `assistant.status` 与 `assistant.parse`；demo 可选通过 `VITE_ASSISTANT_API_BASE_URL` 使用独立网关，同样采用 `/assistant/status` 和 `/assistant/parse`。候选排序与偏好反馈在当前设备进行，没有云端匹配反馈写接口。

CloudBase 在已配置且明确启用 AI 的 parse 请求上，使用 assistantUsage 事务预扣 UTC 日额度（默认每访问者 20、全局 200）；失败尝试也计数，超额返回明确权限错误并由客户端回退规则。status/规则/未配置请求不需要额度集合。REST/独立网关按来源 IP 采用 20 次/10 分钟请求限流；这两种限制并非相同统计范围。

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| `GET` | `/health` | 公开 | 服务健康检查 |
| `GET` | `/public/catalog` | 公开 | 只返回审核通过的资料、作品和已授权公开联系方式 |
| `POST` | `/feedback-reports` | 公开 | 提交应用/作品/发布者举报或反馈，限流 |
| `POST` | `/auth/wechat` | 公开 | 显式微信登录，role可选CONSUMER/PUBLISHER；管理员只由白名单授予，写操作需验证手机号 |
| `PATCH` | `/auth/profile` | 已登录且已绑定手机号 | 保存本人昵称、头像、简介，返回完整本人 `SessionUser` |
| `GET` | `/publisher/profile` | 发布者 | 获取自己的资料 |
| `PUT` | `/publisher/profile` | 发布者 | 保存资料为 `DRAFT` |
| `POST` | `/publisher/profile/submit` | 发布者 | 校验并提交为 `PENDING` |
| `GET` | `/publisher/works` | 发布者 | 获取自己的全部作品状态 |
| `POST` | `/publisher/works` | 发布者 | 新建/编辑作品并保存为 `DRAFT` |
| `POST` | `/publisher/works/:id/submit` | 发布者 | 提交作品审核 |
| `DELETE` | `/publisher/works/:id` | 发布者 | 软停用自己的作品 |
| `POST` | `/uploads` | 登录账户 | 上传 JPG/PNG/WebP，字段 `files`，最多 9 张、单张 8MB |
| `GET` | `/admin/profiles` | 管理员 | 待审核资料 |
| `GET` | `/admin/works` | 管理员 | 待审核作品 |
| `GET` | `/admin/reports` | 管理员 | 待处理举报 |
| `GET` | `/admin/publishers` | 管理员 | 已创建资料的发布者账号视图 |
| `PATCH` | `/admin/profiles/:id` | 管理员 | `APPROVED` / `REJECTED` |
| `PATCH` | `/admin/works/:id` | 管理员 | `APPROVED` / `REJECTED` / `HIDDEN` / `DISABLED`（移除保留审计） |
| `PATCH` | `/admin/reports/:id` | 管理员 | `RESOLVED` / `IGNORED` |
| `PATCH` | `/admin/publishers/:id` | 管理员 | 停用发布者资料和账户 |

管理员修改请求均要求 `reason`，审核结果写入 `moderationActions`。账号处于 `DISABLED`、旧 `FROZEN` 或旧 `DEACTIVATED` 时，登录与受保护接口均拒绝访问，登录不会把停用账号重新激活。

## CloudBase 函数

| 函数 | action | 权限 | 说明 |
|---|---|---|---|
| `public` | `getCatalog` | 公开 | 公开目录 |
| `feedback` | `create` | 公开 | 创建反馈/举报 |
| `auth` | `login` / `loginPublisher` / `me` / `bindPhone` / `switchRole` | 微信上下文 | 微信身份、服务端手机号验证、消费者/化妆师切换；管理员只由白名单授予 |
| `auth` | `saveProfile` | 已登录且已绑定手机号 | 更新本人 `personalProfile`；权限由当前微信身份决定 |
| `publisher` | `getProfile` / `saveProfile` / `submitProfile` | 发布者 | 资料工作流 |
| `publisher` | `listWorks` / `saveWork` / `submitWork` / `deleteWork` | 发布者 | 作品工作流；新发布者无资料时 listWorks 返回空数组 |
| `assistant` | `status` / `parse` | 公开 | 查看配置状态、规则或可选 DeepSeek 需求解析 |
| `admin` | `list` | 管理员 | 拉取发布者、资料、作品、举报队列 |
| `admin` | `moderate` | 管理员 | 审核、隐藏、停用和处理举报 |

## 草稿与公开 DTO

资料保存与作品保存接收约定字段并保存为草稿，允许暂缺必填内容；提交审核时完成严格校验。`id`（新资料）、`userId`、`artistId`、审核状态和公开 DTO 不能由客户端指定。公开目录在后端生成 `publicContact`、清空 `contacts`，客户端须保留后端授权字段。

## 关键请求体

个人账号资料使用 `PersonalProfileInput`，与需要审核的化妆师服务主页分开保存：

```json
{ "nickname": "小咪", "avatar": "/static/avatars/cloud.svg", "bio": "喜欢清透自然的妆容。" }
```

昵称去除首尾空格后为 2—20 个 Unicode 字符，简介不超过 80 个字符。头像可为空、使用四款内置头像，或使用本项目上传服务生成的受信任图片路径；不接受任意外站 URL、临时文件和脚本地址。内置头像保存为四个 SVG 标识，前端仅将这四个标识映射到同名 PNG 显示，兼容微信小程序本地图片；SVG 保留为原创可编辑源。真实模式保存前须验证手机号，保存时再次核查账户未停用。客户端不能指定他人账户、角色、手机号或更新时间；服务端生成 `updatedAt`。本人登录、恢复会话、绑定及切换角色的响应包含 `personalProfile`，公开目录与管理账户列表不包含该字段。当前资料仅供本人查看和编辑，不作为公开社区帖子，也不会发送给需求解析模型。

资料保存不含身份证、实名、人脸或游客资料：

```json
{
  "displayName": "示例化妆师（演示）",
  "avatar": "cloud://...",
  "bio": "公开展示说明，不填写隐私信息。",
  "areaIds": ["gdu-town"],
  "styles": ["日常妆"],
  "scenes": ["日常"],
  "referencePrice": 299,
  "services": [{ "id": "daily", "name": "日常妆", "description": "基础妆面", "referencePrice": 299, "priceUnit": "次", "durationMinutes": 60, "inclusions": ["妆面"], "supportsOnSite": true, "maxPeople": 3 }],
  "serviceNotes": "实际内容站外确认。",
  "contacts": { "wechatId": "example", "phone": "", "showWechat": true, "showPhone": false, "contactConsentAt": "2026-08-04T08:00:00.000Z" }
}
```

作品提交审核必须带 `rightsConfirmed=true`，否则共享校验拒绝提交。服务补充字段是可选值，未提供不能被推荐解释为已经包含或可履约。

## 自拍妆造建议接口（2026-10-11 新增）

`POST /assistant/style` 与 CloudBase `assistant` 函数的 `action=style` 接收相同的 `StyleAgentRequest`。游客可使用；REST 与独立网关沿用助手的来源 IP 限流。相机调用与关键点检测在前端本机完成，接口不支持照片、图片地址、原始关键点或身份标识字段。客户端在发送前拒绝额外字段，服务端入口再次校验，媒体内容不会转发给模型。

```json
{
  "features": {
    "version": 1,
    "source": "wechat-vk",
    "faceShape": "oval",
    "confidence": "low",
    "eyeSpacing": "balanced",
    "eyeAspect": "unknown",
    "noseWidth": "balanced",
    "lipFullness": "unknown"
  },
  "preference": "毕业照想要清透、上镜，不要浓眼线。",
  "scene": "毕业照",
  "skinSelfReport": "unsure",
  "useAi": true,
  "consentVersion": "style-summary-v1"
}
```

`preference` 为 1—500 字，`scene` 可选且不超过 30 字；`skinSelfReport` 可选，为 `dry|oily|combination|balanced|sensitive|unsure`。肤感由用户填写，不能由自拍推断。特征字段均为共享 contracts 定义的枚举，无法确定时使用 `unknown`。`source` 为 `wechat-vk|mediapipe|manual`；自主填写必须用 `manual`、`confidence=low`。confidence 是几何规则稳定性标记，不是统计概率。

`useAi=false` 时客户端直接运行本地规则，不调用接口。只有用户主动选择 AI 且带 `consentVersion=style-summary-v1` 时，服务端才可能调用已配置的模型，发送内容仅为确认后的特征枚举、偏好、可选场景与肤感自述。CloudBase 在可能调用模型前事务预留既有日额度，失败尝试计数；本地模式、无 provider 或所有目录方向均被用户排除时不预留额度。

响应为 `StylePlanResult`：`source=rules|ai`、`featureNotes`、`interpretation`、`recommendations`、`notice`。每条建议包含受控的 `styleId`、`title`、`catalogStyle`、`reason`、`tips`、`keywords`，最多三个方向；明确排除后可少于三个或为空。标题、目录筛选标签和特征说明由本地目录与用户确认的枚举重建。模型理由和建议经过长度、字段、目录、否定偏好和内容边界校验；不合规、超时、额度不足或网络失败时明确使用 `source=rules`，不把回退结果展示为 AI。客户端再次校验回包。

该接口不保存自拍、关键点或推荐会话，不创建预约、客户档案或作品；选择建议后仍进入已有公开作品/化妆师浏览、微信沟通与预约确认流程。

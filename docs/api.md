# Aphro REST API

开发地址：`http://localhost:3000/api`。用户和管理员分别使用 Bearer JWT；管理员接口统一位于 `/admin`。

成功响应：

```json
{ "success": true, "data": {}, "requestId": "uuid" }
```

失败响应：

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "..." }, "requestId": "uuid" }
```

## 公共与用户接口

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| `GET` | `/health` | 公开 | 健康检查 |
| `POST` | `/auth/wechat` | 公开 | 用微信 `code` 换取会话并幂等注册用户 |
| `GET/PATCH` | `/me` | 用户 | 当前用户资料；可改昵称、头像、手机号 |
| `POST` | `/uploads` | 用户 | `multipart/form-data`，字段名 `files`，JPG/PNG/WebP，单张 8MB |
| `GET` | `/certifications/me` | 用户 | 当前认证申请 |
| `POST` | `/certifications` | 用户 | 创建或在被拒后重新提交认证 |
| `GET` | `/artworks` | 公开 | 已通过且未删除作品分页列表 |
| `GET` | `/artworks/:id` | 公开 | 已发布作品详情 |
| `GET` | `/artworks/mine` | 化妆师 | 我的全部作品及审核状态 |
| `POST` | `/artworks` | 化妆师 | 上传作品，初始 `PENDING` |
| `GET/POST` | `/artworks/:id/comments` | 读公开 / 写用户 | 评论列表与发布评论 |
| `POST` | `/reports` | 用户 | 举报作品、用户介绍或评论 |

认证提交示例：

```json
{
  "realName": "张某",
  "avatar": "https://cdn.example/avatar.jpg",
  "bio": "至少二十字的个人介绍与服务经验",
  "idCardImages": ["https://.../front.jpg", "https://.../back.jpg"],
  "certificateImages": ["https://.../certificate.jpg"],
  "portfolio": ["https://.../work.jpg"]
}
```

作品提交示例：

```json
{ "images": ["https://.../art.jpg"], "description": "作品说明", "price": 699, "serviceType": "PORTRAIT" }
```

## 管理员接口

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/admin/auth/login` | 管理员登录 |
| `GET` | `/admin/overview` | 用户、待审、举报与冻结账号统计 |
| `GET` | `/admin/users` | 用户分页、搜索与状态筛选 |
| `GET` | `/admin/users/:id` | 用户、认证、作品与举报概览 |
| `PATCH` | `/admin/users/:id/status` | `NORMAL` / `FROZEN` |
| `DELETE` | `/admin/users/:id` | 软注销用户，body 必须带 `reason` |
| `GET` | `/admin/certifications` | 认证队列 |
| `GET` | `/admin/certifications/:id` | 完整认证材料 |
| `PATCH` | `/admin/certifications/:id/review` | `APPROVED` / `REJECTED`；通过后自动升级角色 |
| `GET` | `/admin/artworks` | 作品审核队列 |
| `PATCH` | `/admin/artworks/:id/review` | 通过/拒绝作品 |
| `PATCH` | `/admin/artworks/:id/moderation` | 删除/恢复作品 |
| `GET` | `/admin/content` | 按 `ARTWORK/PROFILE/COMMENT` 查看违规内容 |
| `PATCH` | `/admin/content/:type/:id/moderation` | 删除/恢复统一内容 |
| `GET` | `/admin/reports` | 举报队列 |
| `PATCH` | `/admin/reports/:id/status` | `RESOLVED` / `IGNORED` |
| `GET/PATCH` | `/admin/settings[/:key]` | 系统设置 |
| `GET` | `/admin/audit-logs` | 管理操作审计日志 |

所有分页列表接受 `page`、`pageSize`，响应为 `{ items, total, page, pageSize }`。筛选字段在对应后台页面中可直接查看。接口验证实现位于 `server/src/routes`，不是仅文档占位。

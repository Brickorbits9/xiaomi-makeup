# Aphro MVP 系统架构

```text
微信小程序 ───────┐
                  ├── HTTPS / JSON ── Express API ── Mongoose ── MongoDB
Admin Dashboard ─┘                       │
                                        ├── 本地上传目录（MVP）
                                        ├── JWT + 角色权限
                                        └── 审计日志
```

## 三端边界

- 小程序只能创建和读取当前用户有权访问的数据，不能直接修改身份、审核状态、举报处理状态或账号状态。
- Admin Dashboard 使用独立管理员令牌，不能拿用户令牌访问管理接口。
- Express 是唯一可信业务入口：认证审核通过时由服务端将 `User.role` 更新为 `ARTIST`；删除内容使用 `deleted=true`；注销账号使用 `DEACTIVATED + deletedAt`。
- MongoDB 不暴露公网客户端连接。身份证照片等材料在 MVP 中由鉴权接口引用；生产环境应将上传适配器替换为私有 COS/OSS，并使用短时签名 URL。

## 模块

| 模块 | 代码位置 | 职责 |
|---|---|---|
| 小程序页面 | `apps/miniapp/src/pages` | 登录、认证、作品、评论、举报与用户体验 |
| 小程序 API 适配 | `apps/miniapp/src/services/api.ts` | API/CloudBase/demo 模式切换、令牌与上传 |
| 后台页面 | `apps/admin/src/views` | 六个管理页面与人工审核工作流 |
| 服务端路由 | `server/src/routes` | 用户 API 与管理员 API |
| 权限中间件 | `server/src/middleware/auth.ts` | 用户、化妆师、管理员三层权限 |
| 数据模型 | `server/src/models` | Schema、索引和状态约束 |
| 共享契约 | `packages/contracts` | 三端枚举、DTO 与分页结构 |

## 可扩展点

- 存储：`upload` 路由当前写本地目录，可替换为腾讯云 COS，不影响认证和作品 DTO。
- AI 审核：未来可在作品创建后投递审核任务，但人工 `status` 与审计日志仍为最终依据。
- 支付/订单：独立新增 `Order`、`Payment` 与幂等状态机，不应复用作品审核状态。
- 推荐：公开作品查询可以在服务层增加排序器，不改变作品写入与审核流程。

当前仓库仍保留原 CloudBase/预约演示代码，便于复用已有页面；新管理闭环的主架构是 Express + MongoDB。

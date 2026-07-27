# Aphro 约妆平台 MVP

Aphro 是包含微信小程序、Web 管理后台、统一 API 与 MongoDB 的约妆平台第一版。默认保留本地演示数据；切换到 `api` 模式后，注册登录、认证、作品、评论、举报和后台管理使用同一套服务端数据。

## 已实现

- 微信小程序：作品与分类、微信授权登录、用户资料、化妆师认证材料上传、作品上传、评论和举报。
- Admin Dashboard：`/admin` 登录、数据概览、用户冻结/恢复/软注销、认证通过/拒绝、作品审核、作品/介绍/评论删除与恢复、举报处理、系统设置。
- Express API：JWT 用户/管理员双会话、参数校验、图片上传、权限控制、限流、统一错误结构和管理员审计日志。
- MongoDB：用户、认证、作品、评论、举报、管理员、系统设置和操作日志模型及索引。
- 扩展边界：支付、订单、AI 审核均未启用；上传存储和审核策略可替换扩展。

## 项目结构

```text
apps/miniapp/          uni-app + Vue 3 微信小程序
apps/admin/            Vue 3 + Element Plus 管理后台
server/                Node.js + Express + Mongoose 统一 API
packages/contracts/    三端共享数据契约
packages/validation/   可复用业务校验
cloud/                 早期 CloudBase 适配层（保留，非默认主架构）
docs/                  API、数据库、架构、测试和部署说明
```

## 本地启动

要求 Node.js `^20.19.0 || >=22.12.0`、pnpm 10、Docker Desktop，以及微信开发者工具。

```bash
cp .env.example .env
docker compose up -d mongodb
pnpm install
ADMIN_PASSWORD='替换为至少12位强密码' pnpm seed:admin
pnpm dev:server
pnpm dev:admin
```

浏览器访问 `http://localhost:5173/admin/`。管理员账号默认是 `admin`，密码是执行 `seed:admin` 时提供的环境变量；仓库不包含默认明文密码。

另开终端启动小程序：

```bash
pnpm dev
```

在微信开发者工具导入 `apps/miniapp/dist/dev/mp-weixin/`。联调统一 API 时在本机 `.env` 配置：

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE_URL=http://localhost:3000/api
```

真机不能使用电脑的 `localhost`，需要改成手机可访问且已加入微信 request/uploadFile 合法域名的 HTTPS 地址。纯界面验收可继续使用默认 `VITE_DATA_MODE=demo`。

## 构建与检查

```bash
pnpm typecheck
pnpm test
pnpm check:static
pnpm build:all
```

生产构建后，Express 会在 `/admin` 提供 `apps/admin/dist` 静态文件。详细配置见 [部署说明](/Users/brickchen/Documents/小咪妆造/docs/deployment.md)。

## 文档

- [系统架构](/Users/brickchen/Documents/小咪妆造/docs/architecture.md)
- [REST API](/Users/brickchen/Documents/小咪妆造/docs/api.md)
- [数据库设计](/Users/brickchen/Documents/小咪妆造/docs/data-dictionary.md)
- [部署说明](/Users/brickchen/Documents/小咪妆造/docs/deployment.md)
- [测试说明](/Users/brickchen/Documents/小咪妆造/docs/testing.md)

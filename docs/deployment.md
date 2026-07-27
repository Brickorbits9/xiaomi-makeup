# Aphro 部署说明

## 1. 环境变量

从根目录 `.env.example` 创建 `.env`。生产必须设置：

- `MONGODB_URI`：启用认证与备份的 MongoDB 连接串。
- `JWT_SECRET`：至少 32 位随机值，不能使用示例值。
- `PUBLIC_BASE_URL`：API 的公网 HTTPS 根地址。
- `CORS_ORIGINS`：Admin Web 的允许来源，多个来源以逗号分隔。
- `WECHAT_APP_ID` / `WECHAT_APP_SECRET`：小程序服务端登录配置。
- `ALLOW_MOCK_WECHAT_LOGIN=false`。

## 2. 数据库与管理员

本地 MongoDB：

```bash
docker compose up -d mongodb
```

创建或轮换首个管理员密码：

```bash
ADMIN_USERNAME=admin ADMIN_PASSWORD='至少12位强密码' pnpm seed:admin
```

密码只保存 bcrypt 哈希。不要把执行命令、`.env` 或数据库导出提交到仓库。

## 3. 构建与启动

```bash
pnpm install --frozen-lockfile
pnpm build:server
pnpm build:admin
NODE_ENV=production pnpm --filter @aphro/server start
```

API 监听 `PORT`，同时在 `/admin` 托管 Admin Dashboard。反向代理应将 `/api`、`/uploads` 和 `/admin` 都转发到该服务，并启用 HTTPS、请求体大小限制和访问日志脱敏。

MVP 上传文件位于 `server/uploads`。容器化部署必须挂载持久卷；真实试运营前建议替换为私有腾讯云 COS，并将身份证材料改为短时签名访问。

## 4. 微信小程序

1. 在 `apps/miniapp/src/manifest.json` 和根目录 `project.config.json` 替换 AppID。
2. 配置 `VITE_DATA_MODE=api` 和公网 `VITE_API_BASE_URL=https://api.example.com/api`。
3. 在微信公众平台把 API 域名加入 `request` 与 `uploadFile` 合法域名。
4. 在隐私保护指引申报头像昵称、相册、相机、手机号和认证材料用途。
5. 执行 `pnpm build`，用微信开发者工具导入 `apps/miniapp/dist/build/mp-weixin/`。

## 5. 发布门禁

- 执行 `pnpm check`，并完成后台登录、冻结/恢复、认证通过/拒绝、作品通过/删除/恢复、举报解决/忽略的端到端验收。
- 确认冻结用户无法继续调用受保护接口，普通用户不能上传作品，用户令牌不能访问 `/api/admin`。
- 配置 MongoDB 备份、告警、最小权限账号和唯一索引。
- 为身份证材料设定访问控制、保留期限与删除流程；日志不得写入图片内容、AppSecret、JWT 或密码。
- 当前 MVP 不接入支付、AI 自动审核或复杂推荐。

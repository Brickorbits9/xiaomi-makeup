# 小咪约妆部署说明

更新：2026-10-09。当前三端预约系统还需要事务数据库、验证手机号、私有客户档案权限和可选订阅模板；先阅读 [三端功能与部署说明](三端功能与部署说明.md) 与cloud/README.md。已有私有配置应保留，仅按新增字段补充。

更新：2026-10-08。构建结果见 [测试与验收](testing.md)。默认 demo 可以运行完整的演示与规则匹配，生产云环境、身份和真实 AI 调用须分别验证。

## 本地 demo

复制 `.env.example` 为私有 `.env`，保留 `VITE_DATA_MODE=demo`。使用已有依赖时不必重新安装；新机器执行 `pnpm install --frozen-lockfile`。运行 `pnpm dev` 做微信开发预览，`pnpm build` 生成微信生产构建。

本地规则需求解析无需 AI 凭证或数据库。浏览器辅助预览使用 `pnpm --filter @makeup-tool/miniapp dev:h5`，H5 不能验证微信系统能力。

## DeepSeek 需求解析

服务端/CloudBase assistant 函数使用 `DEEPSEEK_API_KEY`，并按 `.env.example` 设置 `AI_API_BASE_URL=https://api.deepseek.com`、`AI_MODEL=deepseek-flash` 和 `AI_TIMEOUT_MS=12000`。凭证不能加 `VITE_` 前缀。

- demo 可选通过 `VITE_ASSISTANT_API_BASE_URL=http://localhost:3001/api` 连接独立 AI 网关，目录与反馈继续本地运行，不依赖 MongoDB。
- api 使用服务端 `/api/assistant`，其余业务使用 MongoDB。
- cloud 使用 `assistant` 云函数，在该函数环境变量配置 AI 凭证和外网访问；三端版本共12个函数域。

本机启动网关执行 `pnpm dev:assistant`，默认监听 `127.0.0.1:3001`。H5 预览打开后，访问 `http://localhost:3001/api/assistant/status` 可确认服务是否配置；只有配置 `DEEPSEEK_API_KEY` 且在界面主动选择 DeepSeek 后才发起真实解析。当前凭证未提供，实际 DeepSeek 调用待验证。

构建后 API 使用 `server/dist/index.js`，独立网关使用 `server/dist/assistant-gateway.js`；可分别用 `pnpm --filter @makeup-tool/server start` / `start:assistant` 启动。共享工作区源码在构建时内嵌到 Node 产物，不应直接让普通 Node 导入 TypeScript 工作区源文件。

小程序连接网关须使用真机可访问的 HTTPS 地址，并在公众平台配置 request 合法域名。`localhost` 仅适合运行在同机的 H5 预览。没有配置或调用失败时界面必须说明使用规则解析，不能冒充成功 AI。

AI 只整理需求文本，候选仍来自公开资料。不要把 API key、微信凭证、token 或真实身份信息写进需求。实际模型调用、消耗和响应时间未因本地注入测试通过而获证。

## 方案 A：CloudBase

1. 在微信开发者工具创建/选择云开发环境。
2. `.env` 设置 `VITE_DATA_MODE=cloud`、`VITE_CLOUDBASE_ENV_ID`，重新构建。
3. 按 [CloudBase 初始化说明](CloudBase初始化说明.md) 与cloud/README.md创建基础和三端新增集合/索引，配置拒绝客户端直读直写，构建部署12个云函数；启用AI另建assistantUsage。
4. 全部 12 个云函数配置同一份服务端 `ADMIN_PHONES`，并清空旧 `ADMIN_OPENIDS`；`assistant` 独立配置 AI 参数与日限额（访问者默认 20、全局默认 200，按 UTC 日期）；超额自动降级规则。失败/超时尝试也计入额度。
5. 配置云存储上传权限，确保仅已登录有效发布者上传；导入测试数据前确认环境为测试环境。
6. 执行质量门禁后，用真实游客、普通发布者和管理员账号完成微信端到端测试。

关键读写经云函数进行，数据库默认拒绝客户端直接读写，公开目录也由 public 函数脱敏。

## 方案 B：Express + MongoDB

生产必填 `MONGODB_URI`、至少 32 位随机 `JWT_SECRET`、`WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`ADMIN_PHONES`、公网 HTTPS `PUBLIC_BASE_URL` 和受控 `CORS_ORIGINS`，并关闭 `ALLOW_MOCK_WECHAT_LOGIN`。服务端 `.env` 为私有配置。

```bash
pnpm build:server
NODE_ENV=production pnpm --filter @makeup-tool/server start
```

反向代理公开 `/api` 与受控图片路径，启用 HTTPS、请求限流、大小限制、脱敏日志和备份。本地上传适合开发/内测，真实试运营需要明确存储访问控制与删除流程。

## 小程序与桌面交付

`project.config.json` 指向 `apps/miniapp/dist/build/mp-weixin/`，核对正式 AppID 后导入开发者工具。修改 `.env` 后必须重建，因为客户端配置进入构建产物。

通过本轮验证后运行 `pnpm sync:desktop`。只同步交付代码和配置示例，不同步私有环境配置与真实上传；桌面对应私有文件受排除规则保护，可能仍存在旧值，运行前应由运营者确认。参照 [发布前检查清单](发布前检查清单.md) 完成平台人工事项。

正式发布前填真实主体、客服和投诉方式，完成真实云/微信/AI 验收；不得使用演示数据或历史测试结果宣称正式上线。

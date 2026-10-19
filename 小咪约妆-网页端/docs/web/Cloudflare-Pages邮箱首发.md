# Cloudflare Pages + CloudBase 邮箱首发

本路线发布静态前端到 Pages，后端仍为 CloudBase，不另租服务器。它避免把新域名备案或短信材料作为当前技术上线前置，但实际对外经营、隐私公示与适用要求仍按运营情况处理。首次部署前补齐真实运营主体。中国大陆手机网络可达性不能由代码保证，先实测再推广。

## 当前状态与最短操作顺序

CloudBase 尚未开通；现场检查 Cloudflare 点击 Create app 时要求邮箱验证，腾讯云停在注册邮箱激活页面。两个平台均须账户持有人完成邮件激活后才能继续，尚无真实公网网站。先本人完成两边邮箱验证 → 在腾讯云账号开通上海 CloudBase／经典文档数据库 → 启用邮箱代发、匿名认证并生成公开 Key → 提供环境 ID 与公开 Key → 初始化 27 集合、44 项索引（保留原 43，新增邮箱查询）并部署私有后端 → 发布 Pages 静态目录与配置安全来源 → 第一个维护者完成真邮箱注册，从平台目录核对 UID 加入所有相关函数私有白名单 → 真实端到端验收 → 宣传。

资源开通和费用选择须由账户持有人确认。Pages 免费计划或 CloudBase 入门价格仅是预算线索，不能承诺邮件免费或一次购买包含全部服务。不得通过裸公网函数省略可信平台身份与权限核验。

## 1. 先部署并核验 CloudBase

按 [上线与维护](上线与维护.md) 建立上海地域环境、27 集合、44 项索引（原 43 项加邮箱查询）和私有存储规则，部署 14 个函数。打开匿名认证、邮箱验证码和内置邮件代发；不要使用旧版登录开关代替当前认证配置。

**邮箱验证是发布硬阻断。** Node 身份目录的官方 EndUserInfo 仅保证邮箱／UID 等字段，不保证返回邮箱确认时间。服务端除目录 UID 与可信运行时 UID 一致外，还要求正向 `email_verified=true`、`emailVerified=true` 或有效 `email_confirmed_at`；缺标识默认拒绝，不把“目录中查得到邮箱”当成已验证。全 14 函数的私有 `WEB_EMAIL_OTP_ONLY_CONFIRMED` 默认 false。若真实目录确实缺标识，只有维护者现场确认该环境**仅开启邮箱 OTP**，关闭密码登录、免验证注册及不可信自定义登录入口，并完成真实 OTP 联调后，才可在全部函数将此私有值设为 true；它不能放进 VITE 或前端。明确 false／null 的未确认标识始终拒绝，即便该值为 true。无法完成现场确认时不得绕过阻断公开网站。

将生产 Pages 域名加入 CloudBase 安全来源。首次不知道地址时，可先在 Pages 创建 Direct Upload 项目，记录该项目的 HTTPS 地址，再补配置。开启代发不代表已经验证成功；确认验证策略与安全默认分支后，测试 QQ 邮箱与另一家邮箱投递，包括垃圾箱、过期验证码和频率限制。

管理员先按普通邮箱完成 OTP 注册，再由维护者在可信云控制台确认该账号的实际 CloudBase UID，将 UID 写入所有相关云函数的私有 `ADMIN_WEB_UIDS`。重新登录并验证管理端。网页输入的邮箱、手机号、角色或前端显示不能作为授予管理员的依据；不把业务管理员加入拥有完整腾讯云环境权限的组织管理员来代替应用权限。

## 2. 在本地生成正式网页

只在桌面“小咪约妆-网页端”操作：

```sh
cp .env.web.example .env.web.local
```

填写公开环境 ID、`ap-shanghai` 和 Publishable Key，保持：

```dotenv
VITE_WEB_PHONE_LOGIN_ENABLED=false
VITE_ASSISTANT_API_BASE_URL=
```

私有配置在云函数里填，不在 Pages 环境变量里填管理员 UID、DeepSeek Key、腾讯云 SecretKey 或统计密钥。静态产物是公开文件，任何访问者都能下载。

```sh
pnpm typecheck
pnpm test
pnpm build:cloud
pnpm build:web
pnpm prepare:deploy
node scripts/check-pages-ready.mjs --drag-drop
pnpm verify:original
```

`check-pages-ready` 是只读检查，不会创建资源或发布。未配置环境、非邮箱首发产物、demo、缺少响应头、意外私有文件、超过平台文件限制会拒绝。通过仅证明静态发布前检查通过，不证明邮件、权限、云事务或公网已经验收。

## 3. 最少步骤：控制台上传

1. 登录 Cloudflare → Workers & Pages → Create application → Pages → Direct Upload。
2. 创建项目并选择上传文件夹；**只选择 `dist/web` 的内容**，确保 `index.html` 在上传根目录。禁止选择整个“小咪约妆-网页端”、`cloud/dist`、`.env*` 或 `dist/web-demo`。
3. 在预览部署先查看；确认后发布生产部署，保存真实 HTTPS 地址与部署版本。
4. 将正式域名加入 CloudBase 安全来源，重新打开网站完成真实测试。预览与生产可能使用不同来源，需分别配置。

Pages 单文件上限 25 MiB；控制台拖放最多 1,000 文件，Wrangler 上传最多 20,000 文件。之前检查为 386 个文件、最大 9.131 MiB，最终构建含响应头后数量可能变化，以检查脚本输出为准。[官方 Direct Upload 限制](https://developers.cloudflare.com/pages/get-started/direct-upload/)、[平台限制](https://developers.cloudflare.com/pages/platform/limits/)

构建会将 `deploy/cloudflare/_headers` 复制到产物根目录：HTML 和 release 信息不长期缓存，带指纹的 JS/CSS 长缓存，模型短缓存；摄像头仅允许本站使用，关闭麦克风和定位，设置防嵌入与 MIME 安全头。它不是 CloudBase API 的跨域设置，不会自动配置后端安全来源。未添加可能误挡 SDK、WASM 或图片的泛化 CSP。[响应头说明](https://developers.cloudflare.com/pages/configuration/headers/)

本工程使用 hash 路由，如 `/#/pages/discover/index`，无须为前端页面另外编写 Pages Functions 或 Worker；**不上传 `cloud/functions` 来充当 Pages Functions**。

## 4. 可选：Wrangler 手工发布

控制台上传无需安装 CLI。希望之后用命令发布时，可先安装官方 Wrangler 并登录：

```sh
npm install -g wrangler
wrangler login
node scripts/check-pages-ready.mjs
wrangler pages deploy ./dist/web --project-name YOUR_ACTUAL_PAGES_PROJECT_NAME
```

最后一条是明确远端发布命令，只在确认实际账户、项目、环境和产物后由维护者执行。本工程没有自动执行它。可复制 `deploy/cloudflare/wrangler.pages.example.json` 到工程根目录 `wrangler.json`，填写实际项目名；其 `./dist/web` 路径按根目录配置解释，不能原样在 deploy 子目录执行。不要向示例写私有 Key，也不要把该配置上传网站。

Direct Upload 和 Git 集成的项目选择存在平台限制，当前以最少步骤的手动上传为准；之后要自动构建先查官方项目迁移规则。

## 5. 通过真实验收后再分享

先以两个普通测试账号、一个管理员及两台设备验证：邮件登录、退出与重登、作品上传审核、浏览→微信联系→回来预约、接约→日历、审核→活动管理、云收藏、普通用户越权拒绝与统计口径。摄像头、选图与本地模型在真实 HTTPS 手机上测试；默认不上传自拍，AI 未配置时应明确回退规则。

记录实际投递、手机网络、首屏和模型下载表现，再向真实用户公开链接。`127.0.0.1` 演示地址不是公网网址。邮件/云登录或权限失败时保持受邀测试，不能把演示模式发布成正式入口。

回退时在 Pages 恢复上一份已验证生产部署，CloudBase 云函数独立恢复兼容版本；回退网页不会回退数据库。每天备份与监控详见《上线与维护》。后续有备案域名、希望境内稳定访问时，可把同一 `dist/web` 改发至 CloudBase 网站托管，重新配置安全来源并真实验收，无须重写业务。

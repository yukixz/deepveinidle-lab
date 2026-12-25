# 部署与发布

[本地开发](development.md)

## GitHub Actions 双通道发布

| 触发 | 构建前与本地检查 | 上传与验收 |
| --- | --- | --- |
| PR | `pnpm ci:check`，无需浏览器 | 无部署凭证，不上传 |
| main 推送 | `pnpm ci:check` | 最新提交部署至 preview 分支，在 [Preview](https://preview.dvi-lab.pages.dev) 冒烟 |
| 正式 GitHub Release published | `pnpm release:check` | main 分支部署，精确地址核对全部静态资源，[生产域名](https://dvi-lab.pages.dev) 冒烟 |

仅正式三段版本的 `v${package.json.version}` 标签可发布生产，提交须属于 main 历史。草稿、预发布和单独推送标签不发布生产。两个通道独立排队，上传前检查远端 main。生产拒绝版本倒退、同版本不同提交和无法核验的线上来源。

同一任务从干净检出构建一次，直接上传根目录 `dist/`，上传前复核文件白名单。无独立打包或跨任务凭据复用，禁止把本机旧构建当作 CI 验收结果。Wrangler 仅在上传步骤接收 Cloudflare 凭证。手工部署需另行授权。

仓库管理员须创建 `preview`、`production` Environments，各配置 Secret `CLOUDFLARE_API_TOKEN` 和 Variable `CLOUDFLARE_ACCOUNT_ID`。在 Cloudflare API Tokens 创建 Custom Token，权限为 `Account → Cloudflare Pages → Edit`，Account Resources 选择 `Include → Specific account → Dazzy Ding`，Client IP 过滤留空；如设置到期日须到期前轮换 GitHub Secret。Token 限定目标 Cloudflare 账户，仅上传步骤接收；GitHub Environment 不提供 Cloudflare 通道级权限隔离。工作流 GitHub 权限为 `contents: read`，不自动改写 Release 或发布附件。Environment 分别限制 main 分支和 `v*` 标签；私有仓库的 Environment 功能受 GitHub 套餐限制，若账户不支持须先解决配置，不静默退回仓库级密钥。

## 验证与故障处理

- `pnpm ci:check` 执行静态、格式、单元测试、版本、文档、路由校验和构建。
- `pnpm release:check` 在基础流程上执行原始计算对照、隔离重复提取及未知摘要拒绝、本地全资源 HTTP、11 页双语双视口 44 组浏览器回归、地牢专项和统计脚本隔离验证。使用本机 Chrome 或设置 `RELEASE_BROWSER`。此命令不部署。
- 已构建时可用 `node scripts/release-local.mjs` 单独复现本地回归。视觉修改按影响审阅。浏览器失败时保存诊断和截图。
- 固定域名检查所有页面、跳转、404、缓存和四个接口，浏览器核对版本、战斗完成及导航。CI 仅在浏览器内替代 Cloudflare 统计脚本，不验证统计可用性。每个目标仅对旧入口或接口 404 共用 60 秒就绪窗口，间隔 2 秒，其余错误直接失败。
- 手工核对与当前 `dist/` 对应的站点用 `pnpm release:verify --url https://preview.dvi-lab.pages.dev`，检查全部静态资源、接口与冒烟。默认加载统计脚本，可追加 `--analytics exclude`。不自动选择目标或等待缓存刷新。
- 从 Actions 日志核对提交、部署地址和检查结果。上传后失败可能已经上线，管理员在 Cloudflare 手工回退到上次成功部署并用对应版本重新验收。常规工作流禁止降级。

## 环境与数据

首次发布使用统计前，在 Cloudflare 分别创建预览和生产 D1 数据库，在各自的 D1 Console 执行[建表迁移](../migrations/0001_usage_sessions.sql)，再在 `dvi-lab` Pages 项目的 Preview 和 Production 环境各绑定对应数据库，绑定名均为 `DB`。从仓库根目录运行 Wrangler Direct Upload，Wrangler 从该目录编译 `functions/`，并从发布包读取 `_routes.json`。线上 `release:verify` 用无写入的 GET 检查 `/api/usage` 返回 `405` 和 `Allow: POST`；浏览器验收拦截该上报。D1 写入专项使用本机或预览的测试库。 [使用统计](modules/usage-statistics.md) · [Pages D1 绑定](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases)

首次发布[角色快照](modules/snapshot.md)前，为 Preview 和 Production 分别创建独立 D1 库，执行[专用迁移](../snapshot-migrations/0001_character_snapshots.sql)，分别绑定为 `SNAPSHOT_DB`。先部署接口并配置入口限流（超限返回 429），用预览库验证实际写入、解压回读、CPU 和体积限制。按单库 400 MB 预算和实际平均占用估算容量。确认读取权限、保留期限和删除方式后再发布客户端。线上仅 GET 验证 405，浏览器验收拦截上传。紧急停写可单独阻断 `POST /api/snapshot`。

首次启用管理页的使用统计查询前，在两套 D1 库执行[角色名索引迁移](../migrations/0002_usage_sessions_by_name.sql)，并在 Pages 各环境通过 **Settings → Variables and Secrets** 设置加密 Secret `ADMIN_TOKEN`。可用 `openssl rand -hex 32` 分别生成密钥。线上 `release:verify` 检查 `/api/usage-stats` 无密钥时返回空 `401`，浏览器验收使用合成数据。上线后可用相应环境的密钥打开 `/admin` 验证实际查询。 [Pages Secrets](https://developers.cloudflare.com/pages/functions/bindings/#secrets)

首次发布[打赏页](pages/support.md)前，在预览和生产环境各自的 `DB` 执行[打赏表迁移](../migrations/0003_support.sql)。现有 `ADMIN_TOKEN` 同时授权查询使用统计、管理打赏明细和写入打赏，请核对持有人权限。线上验收读取 `GET /api/support` 的公开字段，并检查 `/api/admin/support` 无密钥返回 401，不执行写操作。

## 发布包白名单

生产包只包含生成的 `index.html`、`assets/` 下带内容哈希的 JS、CSS、SVG、PNG、JPG 和 [固定文件白名单](../scripts/release-common.mjs) 中的资源。原样复制 `404.html`、`_redirects`、`_routes.json`、`_headers`、角色安装脚本和 Work Time 许可证。地牢观测 Worker 仅文件名带哈希，构建时校验其内容与提取器生成的观测脚本一致。页面与模块 Worker 共享构建依赖。保留价格服务的哈希入口用于浏览器验收。禁止上传完整游戏快照、开发模块目录和 Source Map。

[`_headers`](../_headers) 仅对 `/assets/*` 设置 `public, max-age=31536000, immutable`。页面入口和角色安装脚本沿用 Pages 默认的 `public, max-age=0, must-revalidate`。HTTP 验收检查这两类响应的缓存指令。

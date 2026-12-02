# 使用统计

使用 Cloudflare 免费版 Pages Functions 和 D1，按 UTC 日统计实验室使用次数和活跃角色。实验室页面聚焦时尝试上报，每次页面加载最多计一次使用。管理员可在使用统计页或 D1 Console 查询，全站 Visits 继续使用现有 Web Analytics。部署状态见[当前状态](../status.md)。

## 上报规则

- 仅在正式站 `https://dvi-lab.pages.dev`，页面获得焦点时自动读取 userscript 最近缓存的个人角色快照并尝试上报。加载时页面已聚焦也触发。读取只用于获取角色身份，不应用或保存配置。脚本不可用或没有有效角色身份时不发送请求，下次聚焦可再尝试。
- 从快照 `player.id` 和 `player.name` 读取角色身份。ID 和名称都相同才是同一个角色。任一字段不同就分别计数。同一账号的多个角色也分别计数。缺少有效身份字段的旧快照仍可按现有规则导入。
- 正式站每次页面加载生成一个 `session_id`（`crypto.randomUUID()`），仅保存在当前页面内存。刷新或另开标签页生成新值，站内切页沿用原值。同一次加载只允许一个在途上报流程，收到 `204` 后停止上报。失败后可在下次聚焦时沿用同一个 `session_id` 重试。上报异步执行，失败不影响导入或计算。

## 接口与存储

- 同源 `POST /api/usage` 使用 `Content-Type: application/json`。正文是包含 `id` 和 `name` 的 JSON 对象。`id` 转成十进制字符串，再和 `name` 分别按 ASCII 字节编码为小写十六进制字符串。例如角色 `123456`、`Alice` 的正文为 `{"id":"313233343536","name":"416c696365"}`。`session_id` 以原始 UUID 字符串放在 `X-Session-Id` 请求头。
- Function 校验 UUID 格式、正文长度和 JSON 对象字段。两个字段值须为非空、偶数长度且只含 `[0-9a-f]` 的字符串。分别解码后，校验并将 `id` 还原为正安全整数，校验 `name` 为游戏 ASCII 名称。保留角色名原样，区分大小写。无效请求返回空 `400`，写入失败返回空错误响应。
- 用参数绑定向 D1 写入 `utc_date`、`id`、`name`、`session_id`，以 `session_id` 为主键。日期取服务端首次成功入库所用的 UTC 日期。重复请求忽略，首次写入和重复请求均返回 `204 No Content`。同一次加载换角色或跨日重试也只计一次，保留首次入库的角色和日期。客户端上报的身份未经游戏服务器认证。
- 每日使用次数按 `utc_date` 数行；活跃角色数及名单在同一天按 `(id, name)` 去重。

在 D1 Console 查询最近 30 个 UTC 日的使用次数和活跃角色数。

```sql
SELECT utc_date, SUM(uses) AS uses, COUNT(*) AS active_roles
FROM (
  SELECT utc_date, id, name, COUNT(*) AS uses
  FROM usage_sessions
  WHERE utc_date >= date('now', '-29 days')
  GROUP BY utc_date, id, name
)
GROUP BY utc_date
ORDER BY utc_date DESC
```

## 使用统计页

- 通过 `/usage` 或 `/usage/` 进入，菜单无入口。页面沿用实验室的中英文设置和窄屏布局。进入后输入管理员访问密钥解锁，密钥仅存在页面内存，可锁定页面或刷新清除。
- 概览显示今天、近 7 天和近 30 天的活跃人数及会话数。时间窗按服务端 UTC 日期计算并包含今天，分别在整个时间窗内按 `(id, name)` 去重。会话数为窗口内上报行数。
- 按完整角色名称查询每日会话数。查询忽略 ASCII 字母大小写，同名角色的会话计入同一天的合计。按 UTC 日期从新到旧显示，每次最多加载 30 个有记录的日期，可继续加载更早记录。
- 统计数据只通过 `GET /api/usage-stats` 返回。请求使用 Bearer 密钥，服务端通过 Pages Secret `USAGE_READ_TOKEN` 校验。读取使用现有 `USAGE_DB`，以新索引支持角色名查询。数据响应不缓存，不返回原始会话 ID。原上报协议继续使用 `POST /api/usage`。

## 验收

1. 验收已聚焦时加载、重新聚焦、无有效角色时不上报、无需导入即可上报、跨页沿用会话、刷新后生成新会话、失败后沿用会话重试，以及预览或本机页面不自动上报。
2. 用合成数据验收编码往返、非法请求拒绝、同一会话重复及并发请求只存一条、跨日重试保留原记录，以及不同会话的使用次数和活跃角色数。
3. 预览验收使用独立 D1 库，生产绑定单独配置。线上浏览器验收拦截合成角色的统计请求。核对静态路由和现有计算仍正常。 [发布流程](../release.md)
4. 统计页覆盖隐藏导航、双语桌面和窄屏、时间窗边界与跨日去重、角色名查询与翻页、空结果、错误反馈，以及无效密钥无法查询。

按日均 1,000 次 Visits、每次平均 5 次上报估算，Functions 请求约为免费日额度的 5%。D1 以每次请求最多预算两行写入估算，约为免费日写入额度的 10%。实际用量按 Cloudflare 后台计量。 [Pages Functions 定价](https://developers.cloudflare.com/pages/functions/pricing/) · [D1 定价](https://developers.cloudflare.com/d1/platform/pricing/)

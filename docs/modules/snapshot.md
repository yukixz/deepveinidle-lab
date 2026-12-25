# 角色快照采集方案

**白名单协议 v1**

正式站通过独立接口 `POST /api/snapshot` 上报角色快照。独立 D1 库按角色保存最新一份 gzip 数据。`POST /api/usage` 和本机角色导入保持不变。

## 1. 采集原则

1. **原样保留。** 只过滤上传副本。保留 JSON 路径、类型、值和数组顺序，缺失字段不补值，技能经验不换算。
2. **只筛两层。** 根级仅对 `player` 继续筛选一次。其余入选值完整保留，包括嵌套子字段。上游扩充对象时复核采集范围。
3. **覆盖前四页。** 在相同版本和初始设置下，战斗、采集、制造、强化的导入配置、警告和模拟输入须与完整快照一致。

## 2. 采集白名单

**根级 7 项**　`version`、`capturedAt`、`guild`、`worldTick`、`worldBuffs`、`worldBuffsVersion`、`player`。

**player 直接字段 24 项**　其中 22 项用于四页导入，2 项用于存储定位。两层均排除未列出的字段。

| 分类 | 字段 |
| --- | --- |
| 仅供存储定位 | `id`、`name` |
| 模式与时间 | `ironman`、`lastTick` |
| 技能与装备 | `skills`、`equipment` |
| 精通 | `masteries`、`masteryPage`、`masterySkills`、`masteryAway` |
| 住宅与加成 | `house`、`houseFurniture`、`perks`、`guildBonus` |
| 补给与药剂 | `foodItemId`、`eatAt`、`foodMaxTier`、`foodPerTrip`、`brews`、`brewTier`、`brewBuckets` |
| 战斗自动选食 | `bank`、`bankLocked`、`lockedUsable` |

`guild` 保留所属公会名称与标签，`guildBonus` 保留加成。战斗自动选食需要仓库和锁定状态，因此 `bank` 包含非食物库存。

按项目方确认，数据仅用于实验室正常使用。本版不新增授权步骤、弹窗或开关。

## 3. 上报与存储

**触发**　正式站聚焦时，统计与快照共用一次有效桥接读取，分别发送。每次页面加载最多尝试一次快照上传，失败不自动重试。统计仍按原规则重试。两路互不阻塞，本机和预览站不自动上报。

**请求**　将过滤后的 UTF-8 JSON 压缩为 gzip，直接发送二进制正文。设置 `Content-Type: application/gzip` 和 `X-Snapshot-Version: 1`，省略 `Content-Encoding`。协议版本独立于原始 `version`。

**校验**　服务端限制 gzip 为 128 KiB、解压后为 512 KiB，检查版本、两层白名单、字段类型、角色身份和捕获时间。拒绝超过服务端时间 60 秒的快照及无效数据，保留已有记录。日志不记录正文。

| 结果 | HTTP 响应 |
| --- | --- |
| 新增或覆盖成功 | 204 |
| 重复或较旧 | 200，`{"stored":false}` |
| 无效数据、方法错误、超限、媒体类型错误 | 分别为 400、405、413、415 |
| 限流、数据库不可用 | 分别为 429、503 |

**存储**　预览和生产分别绑定独立的 `SNAPSHOT_DB`。表 `character_snapshots` 使用 `WITHOUT ROWID`，不建二级索引。

| 列 | 类型 | 用途 |
| --- | --- | --- |
| id、name | INTEGER、TEXT | 联合主键，角色名区分大小写，沿用现有改名规则 |
| captured_at | INTEGER | 客户端捕获时间，Unix 毫秒 |
| updated_at | INTEGER | 服务端写入时间，Unix 毫秒 |
| schema_version | INTEGER | 白名单协议版本 |
| snapshot | BLOB | 仅含白名单配置和状态的 UTF-8 JSON，经 gzip 压缩 |

从正文读取主键和捕获时间。仅当 `captured_at` 严格增大时原子替换整份快照。改名产生新键，旧键仍占用容量。客户端身份无法证明角色所有权，仅允许受控回读，不提供公开查询。

## 验收

使用合成快照对照四页导入，核对过滤、gzip 和数据库回读后的配置与警告。验证并发乱序、改名、无效输入、库故障和统计独立重试。发布前按[发布流程](../release.md)验证预览库。

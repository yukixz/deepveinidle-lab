# Alice's 实验室 · 设计索引

各页的输入、计算规则、交互和验收标准见页面设计。跨页行为与数据协议见共用设计。项目简介和开发文档见 [README](README.md)。

## 页面设计

| 主题 | 文档 |
| --- | --- |
| 战斗配置、模拟与利润 | [战斗页面](docs/pages/combat.md) |
| 地牢入口、队伍配置、原版模拟与结果 | [地牢页面](docs/pages/dungeon.md) |
| 采集配置、最近点与统计 | [采集页面](docs/pages/gathering.md) |
| 制造配置、配方速率与利润 | [制造页面](docs/pages/crafting.md) |
| 炼金溶解效率与利润 | [炼金页面](docs/pages/alchemy.md) |
| 技能首领的投喂成本、耗时与经验 | [投喂性价比页面](docs/pages/boss-feed.md) |
| 强化概率、投入与收费测算 | [强化页面](docs/pages/enhancement.md) |
| 精通点数、升级成本与最优分配搜索 | [精通页面](docs/pages/mastery.md) |
| 热门日程与筛选 | [预报页面](docs/pages/forecast.md) |
| 角色配置文件导出 | [调试页面](docs/pages/debug.md) |
| 打赏、累计排行榜与打赏管理 | [支持实验室](docs/pages/support.md) |

## 共用设计与数据协议

| 主题 | 文档 |
| --- | --- |
| 导航、语言、布局、保存、角色自动更新、页脚及全局物品价格 | [共用页面框架](docs/shared.md) |
| 战斗、采集、制造、技能首领和地牢的角色配置面板 | [角色配置面板设计](docs/shared.md#战斗采集和制造的角色配置) |
| 数值、次数、百分比和掉落期望数量 | [数字格式化](docs/number-format.md) |
| 物品价格数据、访问协议及页面定价 | [物品价格模块](docs/modules/item-prices.md) |
| 角色快照白名单、独立上报与存储 | [角色快照](docs/modules/snapshot.md) |
| 管理入口、使用次数、活跃角色和上报协议 | [使用统计](docs/modules/usage-statistics.md) |
| 模拟范围、合成角色与上游适配边界 | [模拟范围与角色适配](docs/shared.md#模拟范围与角色适配) |
| 个人角色与地牢队伍的捕获、校验和传递 | [角色导入协议](docs/modules/character-import.md) |

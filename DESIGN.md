# Alice's 实验室 · 设计索引

当前功能、交互、计算规则与验收从下表查阅；每项规则只在所属文件完整维护。项目简介与启动见 [README](README.md)，协作流程见 [AGENTS](AGENTS.md)。

## 产品目标与范围

项目中文名称为“Alice's 实验室”，英文为“Alice’s Lab”，简称 DVI Lab；页头副标题统一为“Deep Vein Idle”，品牌图标使用金色线条烧瓶。浏览器标题、启动提示及用户文档遵循[共用命名规则](docs/shared.md#项目命名)。产品通过战斗、采集与制造模拟、强化成本测算、精通规划及热门加成预报，辅助选择目标和角色配置。各页面的输入、计算边界和验收标准由下表中的设计文件维护。

计算优先复用已核验的原始实现，在访问者浏览器本地执行，静态网页部署到 Cloudflare Pages。模拟普通怪物、组队地牢及支持的采集／制造任务。

手动配置为主要路径，另支持角色 userscript 导入个人配置或当前地牢队伍及隐藏调试页的配置文件导出；不提供完整角色快照模拟、粘贴导入、账号登录、角色操作或私有接口调用。userscript 仅负责角色配置读取与本地传递；市场报价由实验室直接读取官方公开 API，利润由实验室计算。

## 当前规则与维护入口

| 主题 | 文档 |
| --- | --- |
| 物品价格数据、访问协议及页面定价 | [物品价格模块](docs/modules/item-prices.md) |
| 导航、语言、布局、保存、角色自动更新、页脚及全局物品价格 | [共用页面框架](docs/shared.md) |
| 战斗、采集、制造、技能首领和地牢的角色配置面板 | [角色配置面板设计](docs/shared.md#战斗采集和制造的角色配置) |
| 数值、次数、百分比和掉落期望数量 | [数字格式化](docs/number-format.md) |
| 打赏、累计排行榜与打赏管理 | [支持实验室](docs/pages/support.md) |
| 管理入口、使用次数、活跃角色和上报协议 | [使用统计](docs/modules/usage-statistics.md) |
| 战斗配置、模拟与利润 | [战斗页面](docs/pages/combat.md) |
| 地牢入口、队伍配置、原版模拟与结果 | [地牢页面](docs/pages/dungeon.md) |
| 采集配置、最近点与统计 | [采集页面](docs/pages/gathering.md) |
| 制造配置、配方速率与利润 | [制造页面](docs/pages/crafting.md) |
| 技能首领的投喂成本、耗时与经验 | [投喂性价比页面](docs/pages/boss-feed.md) |
| 强化概率、投入与收费测算 | [强化页面](docs/pages/enhancement.md) |
| 精通点数、升级成本与最优分配搜索 | [精通页面](docs/pages/mastery.md) |
| 热门日程与筛选 | [预报页面](docs/pages/forecast.md) |
| 角色配置文件导出 | [调试页面](docs/pages/debug.md) |
| 导入协议、模块职责、原始代码与上游更新 | [工程规范](docs/engineering.md) · [角色协议](docs/modules/character-import.md) · [上游更新](docs/development.md#64-上游更新流程) |
| 运行、测试与内容维护 | [本地开发](docs/development.md) |
| 打包、部署与发布验收 | [发布流程](docs/release.md) |

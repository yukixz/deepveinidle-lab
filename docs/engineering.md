# 工程规范

## 依赖与职责

应用入口装配导航和服务。页面控制器协调输入、存储和任务，视图接收数据并渲染。计算函数不访问 DOM。共用组件通过参数和回调表达差异，不读取页面私有状态。跨页业务规则归共用模块，基础工具不依赖业务。提取公共实现前核对至少两个调用方的语义、错误处理和生命周期。

组件使用稳定的字段标识，明确纯文本与 HTML 的边界。重绘保留焦点、展开状态和滚动位置，卸载释放监听和任务。Worker 取消后不得接收迟到结果。存档校验、迁移和失败处理由所属模块负责。

## 开发约定

手写代码按 Prettier 配置使用两空格缩进、单引号和 110 列参考宽度。文件用 kebab-case，函数与变量用 camelCase。公共接口和复杂数据用 JSDoc 说明约束。注释解释业务原因、上游边界和兼容条件。

模块变更的验证方法见[本地开发](development.md)。

## 6.3 模块职责

### 应用与共用模块

以下路径相对 `src/`。各页的控制器、视图和专用 Worker 位于 `pages/<页面>/`。

| 入口 | 职责 |
| --- | --- |
| `app.js`、`core/` | 导航、服务装配、战斗配置事件、双语文案、上游翻译和图片。战斗、采集与制造通过 `worker-task.js` 终止任务并隔离迟到消息 |
| `components/`、`utils/` | 共用展示组件与基础纯函数。侧栏、搜索选择框、角色配置分组分别见 `sidebar.js`、`search-select.js`、`character-build.js` |
| `character-import.user.js`、`shared/character/` | 脚本读取与本地桥接，实验室负责[校验和转换](modules/character-import.md)、导入面板、自动读取、输入保护和世界增益窗口 |
| `shared/prices/` | [价格协议](modules/item-prices.md)与服务提供只读快照、设价命令和变更通知。存储、官方行情与挂单解析、弹窗和自动导入均在模块内部 |
| `shared/combat/` | 配置规范化、玩家适配、逐刻模拟、统计与排序。`combat-hot.js` 的热门时钟与窗口换算也用于采集和制造 |
| `shared/work/` | 采集选点、制造配方速率、材料与产物估值、存档迁移。共用 `work-import.js` 映射角色，`work-expectation.js` 计算品质、烧焦与奖励期望，用最小背包状态调用原始容量校验 |
| `shared/enhancement/`、`shared/mastery/`、`shared/forecast/` | 分别负责强化校验与解析期望、精通预算与升级成本、热门日程与筛选存储 |

### 页面专用逻辑

| 页面 | 职责 |
| --- | --- |
| 战斗、采集、制造 | 配置交互、模拟调度、结果与升级入口。制造 Worker 只接收配方／品质列表 |
| 地牢 | 五槽队伍、快照关联与导入、原版输入适配、模拟、贡献及费用展示 |
| 技能首领 | 投喂与单层制造耗时、路线估值及比较，使用固定版本的 `vendor/work-time/` |
| 强化 | `enhancement-distribution*.js` 负责[成本分布](pages/enhancement.md#成本分布递推)上下界递推、费用网格细化与后台求解 |
| 精通 | `mastery-optimizer*.js` 负责[搜索与复核](pages/mastery.md#计算最优分配方案)，`mastery-work-estimate.js` 用 work-time 快速估算 24 小时指标，`mastery-result-*.js` 与 `mastery-plan-view.js` 管理方案、版本兼容、跨标签冲突与展示 |
| 预报、调试 | 分别展示热门日程与筛选、导出角色配置 JSON |
| 支持与管理 | `pages/support/` 展示[打赏榜](pages/support.md)，`pages/usage/` 管理[统计](modules/usage-statistics.md)与打赏记录。`src/core/usage-statistics.js` 上报统计，管理接口共用 `functions/_lib/admin.js` 验证密钥 |

### 生成与构建

- `vendor/game-original.js` 保存公开快照，[`scripts/upstream-config.mjs`](../scripts/upstream-config.mjs) 维护已审阅的版本适配信息，生成的 `vendor/manifest.json` 记录来源、摘要、声明位置和导出映射。`scripts/extract.mjs` 分析 AST 与作用域依赖，校验摘要和映射。`scripts/dungeon-observation.mjs` 生成种子派生、进度与明细记录。禁止手改 `src/upstream.js` 和 `src/dungeon-observed-worker.js`。
- `scripts/build.mjs` 使用 Vite 构建模块依赖图并复制固定文件。图片在 `src/core/images.js`、模块 Worker 在调用文件内使用静态 `new URL(相对路径, import.meta.url)`，生产图片带哈希，Worker 源文件名以 `-worker.js` 结尾。
- 本机服务与独立计算对照见[本地开发](development.md)，构建、部署与验收见[发布流程](release.md)。

## 样式

`src/style.css` 按层叠顺序加载 `src/styles/` 下的主题变量、基础元素、布局、组件和页面样式。字号按[全站字体](shared.md#全站字体)使用 `tokens.css` 中的 `--font-xs` 至 `--font-xl` 或继承父级，窄屏及紧凑容器复用已有档位。颜色优先使用 tokens 中的主题变量，页面特例限定到页面容器。新增样式先检查已有组件与断点，调整导入顺序须核对同权重规则和窄屏布局。

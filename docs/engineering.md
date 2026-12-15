# 工程规范

## 依赖与职责

应用入口装配导航和服务。页面控制器协调输入、存储和任务，视图接收数据并渲染。计算函数不访问 DOM。共用组件通过参数和回调表达差异，不读取页面私有状态。跨页业务规则归共用模块，基础工具不依赖业务。提取公共实现前核对至少两个调用方的语义、错误处理和生命周期。

组件使用稳定的字段标识，明确纯文本与 HTML 的边界。重绘保留焦点、展开状态和滚动位置，卸载释放监听和任务。Worker 取消后不得接收迟到结果。存档校验、迁移和失败处理由所属模块负责。

## 开发约定

手写代码按 Prettier 配置使用两空格缩进、单引号和 110 列参考宽度。文件用 kebab-case，函数与变量用 camelCase。公共接口和复杂数据用 JSDoc 说明约束。注释解释业务原因、上游边界和兼容条件。提交按目的拆分，使用 `类型(范围): 中文摘要`。修改共用能力须覆盖各调用方，交互验证覆盖中英文、键盘和窄屏。操作见[本地开发](development.md)。

### 6.3 模块职责

| 文件 | 职责 |
| --- | --- |
| `vendor/game-original.js` | 共用游戏计算的完整公开资源快照 |
| `vendor/manifest.json` | 来源、摘要、导出映射、原始声明位置与摘要 |
| `scripts/extract.mjs` | AST 与作用域依赖分析、已审阅摘要及映射校验、生成原始代码子集 |
| `src/upstream.js` | 生成的原始声明与语义导出，禁止手工修改 |
| `src/shared/combat/model.js` | 输入规范化、玩家状态适配、配置过滤、结果组合与排序 |
| `src/shared/combat/simulation.js`、`src/pages/combat/simulation-worker.js` | 原始战斗函数状态适配、可配置时长统计及异步计算 |
| `src/shared/work/gathering-model.js`、`src/shared/work/gathering-simulation.js`、`src/pages/gathering/gathering-worker.js`、`src/pages/gathering/gathering-controls.js` | 独立采集配置与导入、原始工作逐刻适配、最近点选择、异步进度及页面交互 |
| `src/shared/work/crafting-model.js`、`src/shared/work/crafting-store.js`、`src/shared/work/crafting-simulation.js`、`src/pages/crafting/crafting-worker.js`、`src/pages/crafting/crafting-controls.js` | 制造角色配置及旧存档迁移、配方速率模拟、材料消耗与产物估值及页面交互（Worker只接收配方／品质列表，不区分订单与速率模式） |
| `src/pages/boss-feed/`、`vendor/work-time/` | 技能首领角色配置、投喂及单层制造耗时、路线估值和比较页面。耗时使用固定版本的 work-time 浏览器模块 |
| `src/shared/work/work-expectation.js` | 采集／制造共用机会期望、品质、烧焦及奖励容量门槛；支持直接写入目标期望账本，使用最小背包状态调用原始容量校验，不改原始过程 |
| `src/shared/character/world-buffs.js` | 战斗、采集与制造共用世界增益窗口校验、捕获时汇总与旧捕获提示 |
| `src/shared/work/work-import.js` | 采集与制造共用角色导入校验及字段映射 |
| `tests/crafting.test.mjs` | 有效配方／品质原始离线对照、烧焦／升级／限次、材料预算、窗口速率与导入回归 |
| `tests/gathering.test.mjs` | 最近点及起点一致性、四技能全部任务／点位原始离线对照、配置与导入回归 |
| `src/shared/enhancement/enhancement.js`、`src/pages/enhancement/enhancement-controls.js` | 强化专用校验、导入、解析期望与独立页面交互 |
| `src/pages/enhancement/enhancement-distribution.js`、`src/pages/enhancement/enhancement-distribution-worker.js` | 成本 CDF 上下界递推、费用网格细化与后台求解；算法、误差及资源预算见[强化计算规则](pages/enhancement.md#成本分布递推) |
| `src/shared/forecast/hot-forecast.js`、`src/shared/forecast/forecast-filters.js`、`src/pages/forecast/forecast-controls.js` | 热门日程计算、多选筛选规范化与独立本地存储、预报页面交互 |
| `src/pages/support/`、`src/pages/usage/support-admin.js`、`functions/api/support.js`、`functions/api/admin/support.js` | [打赏页与管理](pages/support.md)，统计与打赏共用 `functions/_lib/admin.js` 验证密钥。 |
| `src/shared/combat/combat-hot.js` | 战斗热门加成时钟映射，采集和制造复用带技能参数的日程和窗口换算 |
| `src/components/search-select.js` | 可搜索选择框与键盘交互 |
| `src/core/i18n.js` | 上游翻译整合与缺失名称补充 |
| `src/character-import.user.js` | 角色配置读取与脚本管理器本地存储桥接 |
| `src/shared/character/character-import.js`、`src/shared/character/import-controls.js`、`src/shared/character/character-auto-import.js` | 全部支持字段校验与转换、共用角色导入面板、各页独立配置选项、手动／自动读取调度、页面／输入保护及跨页面请求 |
| `tests/character-import.test.mjs`、`tests/character-auto-import.test.mjs`、`tests/browser/character-auto-import-browser.mjs` | 字段映射、角色脚本桥接、共用角色配置自动更新及旧设置兼容、页面生命周期与输入保护回归 |
| `src/components/character-build.js` | 战斗、采集、制造与地牢共用的技能、装备和分组渲染 |
| `src/pages/dungeon/dungeon-model.js`、`src/pages/dungeon/dungeon-controls.js`、`src/pages/dungeon/dungeon-results.js` | 五槽配置、原版队伍输入适配、模拟生命周期与结果展示 |
| `scripts/dungeon-observation.mjs` | 生成地牢 Worker 的种子派生、进度和明细记录 |
| `src/pages/dungeon/dungeon-import.js` | 校验队伍快照与成员关联，转换为可编辑地牢配置 |
| `src/pages/debug/debug-controls.js`、`tests/debug-controls.test.mjs` | 隐藏调试页、角色配置 JSON 下载及失败状态验证 |
| `src/shared/mastery/mastery.js`、`src/pages/mastery/mastery-controls.js` | 独立精通预算、升级成本、配置校验与双语交互 |
| `src/pages/mastery/mastery-optimizer.js`、`src/pages/mastery/mastery-optimizer-worker.js`、`src/pages/mastery/mastery-optimizer-controls.js` | 目标策略、有界搜索、独立复核与专用 Worker；冻结输入、运行任务输入检查与迟到消息隔离；任务重置与已完成推荐独立，应用只填入本页目标。具体预算、评分和交互见[精通优化设计](pages/mastery.md#计算最优分配方案) |
| `src/pages/mastery/mastery-work-estimate.js` | 精通快速模式。使用采集／制造场景的角色、工位、仓库和增益，适配内置 work-time 的单次期望与批次耗时，折算 24 小时指标 |
| `src/pages/mastery/mastery-result-store.js`、`src/pages/mastery/mastery-result-controls.js`、`src/pages/mastery/mastery-plan-view.js` | 精通双栏分配保存、历史指标与共用卡片展示、跨标签冲突检查；新计算严格校验，恢复仅校验分配等级。计算、搜索、估值或上游规则不兼容时更新计算兼容版本，旧分配仍可应用，指标标记历史版本；辅助信息异常明确提示且不丢分配 |
| `tests/mastery-optimizer.test.mjs`、`tests/browser/mastery-optimizer-browser.mjs` | 独立穷举算例、真实模拟对照、预算／缺价／异常与种子隔离，以及真实 Worker、取消、结果保留和双语窄屏验证 |
| `src/shared/prices/price-protocol.js`、`src/shared/prices/price-service.js` | 物品价格八项数据的只读快照、固定公开协议、统一设价命令及分类变更通知 |
| `src/shared/prices/item-prices.js`、`src/shared/prices/item-price-store.js`、`src/shared/prices/market-import.js`、`src/shared/prices/item-price-controls.js`、`src/shared/prices/price-auto-import.js` | 价格模块内部规则、存储、官方价格及挂单总量解析、管理弹窗与自动导入通知 |
| `src/app.js`、`src/core/copy.js` | 导航、全局服务装配、战斗配置事件和双语文案 |
| `src/pages/combat/` | 角色面板、模拟调度、战斗结果与升级入口 |
| `src/pages/dungeon/member-panel.js`、`src/pages/dungeon/outcome.js` | 地牢成员字段、战斗结果与费用展示 |
| `src/core/worker-task.js` | 战斗、采集、制造的任务终止与迟到消息隔离 |
| `src/components/`、`src/utils/` | 通用展示组件和基础纯函数 |
| `src/components/sidebar.js` | 共用品牌与导航、窄屏抽屉、侧栏弹窗关闭后的焦点回退 |
| `src/core/images.js` | 界面图片通过静态 `new URL(相对路径, import.meta.url)` 引用，生产构建生成哈希地址。 |
| `scripts/build.mjs` | Vite 生产构建、模块 Worker 共用依赖图、固定文件复制。模块 Worker 入口使用同文件中的静态 `new URL(相对路径, import.meta.url)`，文件名以 `-worker.js` 结尾。 |
| `scripts/release.mjs`、`scripts/release-*.mjs` | 发布三阶段编排、证据摘要、隔离提取、HTTP／浏览器验收与完整日志 |
| `scripts/native-audit.mjs` | 全部页面独立原始计算对照，常规发布唯一完整对照入口 |
| `scripts/serve.mjs` | 仅监听本机的静态预览服务 |
| `tests/model.test.mjs` | 计算、配置、完整性及源码一致性回归测试 |

运行网页不需要安装开发依赖，启动方式见 [本地开发](../docs/development.md)。原游戏代码和数据归原作者，保存来源不代表获得开源许可。

## 样式

`src/style.css` 按层叠顺序加载 `src/styles/` 下的主题变量、基础元素、布局、组件和页面样式。字号按[全站字体](shared.md#全站字体)使用 `tokens.css` 中的 `--font-xs` 至 `--font-2xl` 或继承父级，窄屏及紧凑容器复用已有档位。颜色优先使用 tokens 中的主题变量，页面特例限定到页面容器。新增样式先检查已有组件与断点，调整导入顺序须核对同权重规则和窄屏布局。

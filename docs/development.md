# 本地开发

[项目入口](../README.md) · [工程规范](engineering.md) · [发布流程](release.md)

## 本机服务

使用 Node.js 20 或更高版本，按[快速启动](../README.md#快速启动)运行源码服务。默认端口为 4173，可通过 `PORT` 修改。服务仅监听本机，根地址跳转到 `/combat`，未知路径返回 404。页面地址见[导航与网址](shared.md#21-导航与网址)。

本机服务有意不开放 `docs/`、`reports/` 与 `AGENTS.md`；文档通过仓库或本地编辑器阅读。README 与 DESIGN 仍可直接访问，但其拆分文档链接不属于网页预览服务范围。

`/admin` 可用静态服务检查页面入口和锁定界面。验证实际查询时用 `wrangler pages dev`、本机 `DB` 和测试用 `ADMIN_TOKEN`，在本地数据库执行 `migrations/` 内的迁移。发布前浏览器检查会拦截统计查询与公开打赏榜并返回合成数据。 [管理页](modules/usage-statistics.md#管理页)

运行 `node tests/browser/appreciation-browser.mjs`，用内存 SQLite 和本机浏览器验证[打赏](pages/support.md)的公开页面、管理员操作及共用密钥。静态服务没有榜单接口，实际联调使用上述本地 Pages 环境。

## 开发环境与检查

推荐使用与 CI 一致的 Node.js 24 和 pnpm 10.11.0，运行 `pnpm install --frozen-lockfile` 安装开发依赖。

`pnpm format` 格式化手写 JS 与 CSS，`pnpm lint` 检查常见错误，`pnpm check` 串行执行静态规则、格式检查和全部单测。生成代码、原始资源、独立角色脚本及按函数原文生成 Worker 的提取逻辑保留原格式。

安装依赖后用 `pnpm build` 在仓库根目录生成 `dist/`，然后用 `pnpm preview` 按项目路由在本机预览生产静态资源并模拟[发布缓存策略](release.md)。源码开发服务保持 `no-store`。两种本地服务默认都使用 4173 端口，同时运行时可用 `PORT=4174 pnpm preview`。预览不运行 Pages Functions。构建只覆盖通过白名单检查的已有产物目录；遇到未知文件先核对其来源。源码专项仍使用 `pnpm start`。部署使用[发布流程](release.md)。

### 变更验证范围

按实际影响选择本地检查，范围不明或发现异常时扩大验证。CI 统一执行全量静态、格式及单元测试。

| 变更 | 本地检查 |
| --- | --- |
| 文档、注释 | 核对事实、命令、链接和锚点 |
| 文案、局部样式 | 相关文件静态及格式检查，查看受影响的语言和视口 |
| 单页交互 | 相关单测与页面专项，涉及重绘时检查焦点、展开和滚动状态 |
| 计算、存档、共用模块 | 全量单测与受影响调用方，计算核对原始实现，存档覆盖迁移 |
| 全局布局 | 全页中英文、桌面与 390px 窄屏矩阵和相关键盘交互 |
| 上游、构建、路由、发布工具 | 相关完整回归，覆盖生成、动态加载和 Worker 等受影响边界 |
| 正式发布 | 按[发布流程](release.md)完整检查 |

以下命令分别检查基础模型与源码一致性、采集模拟与导入、调试页导出、强化计算与交互。

```sh
node --test tests/model.test.mjs
node --test tests/gathering.test.mjs
node --test tests/debug-controls.test.mjs
node --test tests/enhancement.test.mjs tests/enhancement-controls.test.mjs
```

需要完整测试时运行：

```sh
node --test tests/*.test.mjs
```

重新提取原始计算代码时，安装开发依赖后执行：

```sh
node scripts/extract.mjs
```

主程序位于 `vendor/game-original.js`，入口、词典、地牢 Worker 和版本信息同存于 `vendor/`，来源、摘要、语义导出及声明摘要记录于 `vendor/manifest.json`；当前快照与提取边界见[原始代码复用](development.md#62-原始代码复用)。禁止手工修改生成文件 `src/upstream.js` 和 `src/dungeon-observed-worker.js`；更新资源前遵循[上游更新流程](development.md#64-上游更新流程)，完成映射审阅、重新提取及回归验证。

## 专项检查

浏览器专项使用独立 Chrome／Chromium 和本机回环端口，不连接游戏账号。按上表选择专项，视觉变更审阅受影响界面。专项结果不能替代[完整发布验收](release.md)。

### 地牢、技能首领与强化

| 范围 | 命令 | 重点 |
| --- | --- | --- |
| [地牢](pages/dungeon.md) | `node --test tests/dungeon.test.mjs tests/dungeon-import.test.mjs tests/routing.test.mjs` | 原版 Worker 逐轮对照、角色贡献、失败分类、五槽导入、路线及路由 |
| 一键检查 | `node --test tests/dungeon-check.test.mjs` | 规则与边界 |
| 一键检查界面 | `node tests/browser/dungeon-check-browser.mjs` | 先启动本机服务，核对分栏、输入、保存和旧设置 |
| [技能首领](pages/boss-feed.md) | `node --test tests/boss-feed.test.mjs tests/routing.test.mjs` | 计算、行情、精通投影和路由 |
| 技能首领界面 | `node tests/browser/boss-feed-browser.mjs` | 合成行情与角色，截图见 `.test-artifacts/boss-feed/` |
| [强化](pages/enhancement.md) | `node --test tests/enhancement-distribution.test.mjs tests/enhancement.test.mjs tests/enhancement-controls.test.mjs tests/enhancement-items.test.mjs tests/item-prices.test.mjs` | 消耗、均值、CDF、分位数边界与容差、资源预算、定价、迁移及导入 |

强化界面先启动本机服务，执行 `node scripts/check-enhancement-distribution-browser.mjs [输出目录] [目标网址]`。默认访问 `http://127.0.0.1:4173`，输出至 `.test-artifacts/enhancement-distribution/`。用测试价格与真实 Worker 核对布局、三档成本、收费、取整和保存重置，用受控 Worker 检查异常与旧结果隔离。结合日志、`summary.json` 和截图审阅。

更新 `@dvi-lab/work-time` 后执行 `pnpm vendor:work-time` 同步浏览器模块、许可证和摘要，静态检查与安装版本的一致性。

## 精通最优分配专项

行为与验收以[精通页面](pages/mastery.md)为准。单元回归：

```sh
node --test tests/mastery.test.mjs tests/mastery-controls.test.mjs tests/mastery-result-store.test.mjs tests/mastery-optimizer.test.mjs
```

覆盖成本与规划草稿、导入保留、计算策略与真实模拟对照、预算及搜索下限、新结果严格校验、合法分配恢复、历史指标与存储冲突。修改共用模拟、价格协议或搜索控件时，按影响范围补跑 `tests/simulation.test.mjs`、`tests/price-protocol.test.mjs`、`tests/enhancement-items.test.mjs`。

四套浏览器专项统一使用 `node tests/browser/<脚本> [输出目录] [目标网址]`：

| 脚本 | 默认输出目录 | 主要范围 |
| --- | --- | --- |
| `mastery-optimizer-browser.mjs` | `.test-artifacts/mastery-optimizer/` | 原四目标、三档搜索与两种预算的真实Worker；目标应用、冻结价格、保留旧推荐、运行取消／迟到隔离及保存失败 |
| `mastery-result-slots-browser.mjs` | `.test-artifacts/mastery-result-slots/browser/` | 双栏覆盖／删除／应用、导入刷新保留、超预算和低于当前恢复、旧引擎／异常辅助信息、无效点数草稿、跨标签冲突与卡片布局 |
| `mastery-xp-browser.mjs` | `.test-artifacts/mastery-xp/browser/` | 三个经验目标的真实 Worker、采集／制造快速模式、切换取消、双语窄屏、配方品质、自动应用与双栏恢复 |
| `mastery-search-browser.mjs` | `.test-artifacts/mastery-search/search/` | 三类候选排序与双语搜索、鼠标／键盘、无匹配和取消、仅确认不同选择取消任务、实际Worker请求目标 |

共用 `tests/helpers/mastery-browser.mjs`，默认启动临时服务并关闭行情自动导入。指定网址时直连目标。正常计算使用真实 Worker，取消、迟到和错误使用受控替身。

<a id="角色捕获-worker-专项"></a>

## 角色捕获专项

运行 `node --test tests/character-capture.test.mjs tests/character-import.test.mjs tests/market-import.test.mjs` 验证角色捕获、保存协调、市场消息隔离、角色桥接及官方市场价格适配。运行 `node scripts/check-capture-browser.mjs` 后，在 Chrome 打开 `http://127.0.0.1:4186/`，页面自动验证直接捕获（不提供 Worker／Blob API）、完整 you（含未知字段）、慢存储合并、跨连接隔离和失败提示，完成后显示 PASS。此服务只暴露测试页与当前候选脚本，不连接游戏，GM 存储和 WebSocket 使用合成替身；`PORT` 可修改端口。源码变化后刷新重测，结束后停止服务。

本地合成消息验证不代表脚本管理器沙箱兼容或真实账号卡顿改善；安装／更新角色脚本后仍须刷新游戏和实验室，并单独记录该环境的验收。角色数据不兼容或保存失败时明确提示失败并要求刷新。

## 发布工具开发

- `node --test --test-reporter=tap tests/release-tools.test.mjs` 检查发布工具，HTTP 测试使用临时回环服务器。
- `node scripts/native-audit.mjs` 执行全部页面的独立原始计算对照。
- 固定版 playwright-core 使用本机浏览器，可用 `RELEASE_BROWSER` 指定路径。发布命令与诊断见[发布流程](release.md)。

## 官方市场价格与价格弹窗专项

运行 `node --test tests/market-import.test.mjs tests/item-prices.test.mjs tests/item-price-store.test.mjs tests/item-price-status.test.mjs tests/price-protocol.test.mjs tests/price-service.test.mjs tests/price-preferences.test.mjs tests/page-prices.test.mjs`。

| 命令 | 检查范围与输出 |
| --- | --- |
| `node tests/browser/market-prices-browser.mjs` | 联网核验官方 API 真实跨域，异常须报错。弹窗、导入锁定和错误保留使用受控响应，另测无 Worker／Blob 的直接捕获。输出到 `.test-artifacts/market-prices/` |
| 上述命令加 `--toolbar-only` | 使用替身检查刷新、重试、锁定、自动开关、五分钟边界和通知。可用 `--out <目录>`、`--base-url <目标网址>` |
| `node tests/browser/price-refactor-browser.mjs [输出目录]` | 行情、挂单量、默认来源、持久化、焦点返回、设置独立重置和强化覆盖。默认输出到 `.test-artifacts/price-refactor/protocol/` |

## 上游版本适配专项

运行 `node --test tests/upstream-*.test.mjs tests/enhancement.test.mjs tests/mastery.test.mjs`。重点检查等级上限与迁移、精通切页、护符、选仓、煤矿、书台、强化与升级编码、烟花、巨像、代币、商人售价及任务隔离。锁定食物和旧捕获由角色导入与捕获测试覆盖。独立对照通过 `scripts/native-questless.mjs` 分日维持空任务。[`native-audit.mjs`](../scripts/native-audit.mjs) 只从清单读取快照元数据，独立审阅其符号映射、依赖分析和环境访问特例，不从主提取器或自动匹配结果同步。

| 浏览器命令 | 范围 |
| --- | --- |
| `node tests/browser/upstream-browser.mjs --out .test-artifacts/upstream/browser` | 战斗、采集、强化、精通的配置与保存、来源版本及无 Worker／Blob 的合成捕获。可指定 `--url <目标网址>`，加 `--combat-only` 仅查护符与等级提示 |
| `node tests/browser/upstream-browser.mjs --caps-only --out .test-artifacts/upstream/caps` | 精通和家园上限、越界提示、合法值恢复与旧存档保护 |
| `node tests/browser/upstream-1212-browser.mjs [输出目录] [目标网址]` | 105 级工具、副手、套装、品质和强化限制、保存与升级配方 Worker。默认输出到 `.test-artifacts/upstream-1212/browser/` |

## 采集与制造表格专项

| 单测命令 | 范围 |
| --- | --- |
| `node --test tests/work-simulation-settings.test.mjs` | 时长、旧存档、导入和制造窗口 |
| `node --test tests/crafting-display.test.mjs` | 列序、品质、每日折算、耗时排序、次数、经验和异常行 |
| `node --test tests/crafting.test.mjs tests/crafting-upgrades.test.mjs tests/crafting-store.test.mjs` | 六技能、装备升级、材料、原始计算、旧配置和坏存档 |

执行 `node tests/browser/<脚本> [输出目录] [目标网址]`。指定网址时直连目标。正常计算使用真实 Worker，异常与迟到消息使用受控场景。

| 脚本 | 默认目录（相对 `.test-artifacts/`） | 范围 |
| --- | --- | --- |
| `work-simulation-settings-browser.mjs` | `work-settings/settings/` | 整数小时、每天展示、热门、导入、保存、重置和任务隔离 |
| `gathering-table-browser.mjs` | `gathering-table/` | 排序、经验、次数、耗时与完成概率、等待和失败 |
| `crafting-table-browser.mjs` | `crafting-table/` | 同上，另查升级固定耗时、名称品质不折行与全局价格联动 |
| `simulation-heading-browser.mjs` | `heading-status/` | 战斗、采集和制造的状态位置、换行、进度、失败及完成隐藏 |
| `crafting-filter-browser.mjs` | `crafting-filters/demand/` | 分类与品质交集、搜索和输入法、缓存补算、种子和起点、切换隔离及原始模拟对照 |

## 共用角色自动更新专项

- `node --test tests/character-auto-import.test.mjs tests/character-import.test.mjs tests/character-masteries.test.mjs tests/crafting-store.test.mjs tests/crafting-display.test.mjs` 检查导入、共用精通、偏好迁移、坏存档和并发。
- `node tests/browser/character-auto-import-browser.mjs [输出目录]` 用受控桥接检查战斗、采集、制造、强化及精通的独立开关、焦点合并、重绘、库存忽略、精通保留和迟到响应。默认输出到 `.test-artifacts/character-auto-import/browser/`。技能首领另测。

## CI 发布开发

用 `node --test tests/ci-*.test.mjs tests/release-*.test.mjs` 核对版本保护、双通道验收、资源、缓存和统计隔离。工作流见 `.github/workflows/`，实际远端事件、环境权限和上传需在授权发布时验证。

统计隔离专项：`node tests/browser/release-analytics-browser.mjs .test-artifacts/analytics-isolation/result.json`，使用隔离 Chromium 和受控脚本响应，不访问真实统计服务；覆盖排除／真实模式、精确脚本匹配、版本与查询参数、其他脚本执行及错误保留，结果独立落盘。CI 在完整检查后执行该专项；线上验收边界见[发布流程](release.md#github-actions-双通道发布)。

## 6.2 原始代码复用

- 游戏地址：<https://deepveinidle.com/>。
- 战斗、采集、制造、强化、精通、热门、技能首领及行情目录共用 [游戏 1.0.1240 公开资源](https://deepveinidle.com/assets/main-cJWEZwTY.js)。`vendor/manifest.json` 记录语义映射与 SHA-256，生成模块为 `src/upstream.js`。技能首领与精通快速模式均使用该模块提供的游戏规则调用工时库。工时库以原版的碎片掉落、品质和速度溢出函数估算采集回仓批次。精通产出及估值继续使用共用掉落期望账本。
- 技能、敌人、采集目标及物品的共用像素图集由 `node scripts/extract-icons.mjs` 离线生成。更新上游后，先核对技能、敌人、采集路线和物品绘图函数映射，重新提取计算模块，再使用本机 Chrome（可通过 `RELEASE_BROWSER` 指定）生成 `src/assets/game-icons.png` 和 `src/core/game-icon-index.js`。用 `node --test tests/game-icons.test.mjs` 核对上游快照及图集摘要，检查技能、任务、物品及品质覆盖。
- 地牢沿用同一快照的地牢目录、后勤路线、入场选项与结果汇总，并原样保留该客户端引用的 [地牢模拟 Worker](https://deepveinidle.com/assets/depthssim.worker-UQ963i3H.js)。提取器校验 Worker 的 SHA-256 和客户端资源引用，来源记录于 `vendor/manifest.json` 的 `dungeonWorker`。提取器基于已校验资源生成 `src/dungeon-observed-worker.js`，其摘要记录于同一清单。生成时在已核验的状态和事件出口加入角色贡献、逐角色消耗及结束原因记录，保留原版模拟过程和整队汇总。地牢批次种子通过原版整数混合函数派生每场挑战的种子，种子 0 使用原版样本序列。浏览器运行本站静态资源，合成入场资料无需请求游戏队伍接口。
- 全局行情筛选的一级分类复用原始 `marketCategories`，剔除宝石快捷分类后将宝石纳入资源；上游同步时核对该导出、细分类归属与价格存档迁移。
- 保存完整公开资源；`.gitattributes` 仅对 `vendor/game-original.js` 关闭行尾空格检查，保留上游模板字符串中的原始空格及完整摘要，其余空白检查保持。原样提取计算函数及数据依赖，不加载整个游戏应用，也不依赖游戏账号。函数体及数据字面量保持原样，每个提取声明可追溯并校验摘要；原始计算模块不依赖 DOM、网络或账号。压缩符号只是当前快照定位信息，不是稳定接口。
- 制造任务按初始仓库重选最近制造点；采集任务无输入材料时保留指定点。制造适配的默认起点与选仓规则见[制造页面](pages/crafting.md)。
- 制造／强化订单、增强契约、后备任务及农场杂务进入原始依赖闭包，但不新增手动配置功能；手动玩家保持这些状态为空。当前不提供完整角色快照输入。

## 6.4 上游更新流程

1. 用 [公开资源检查](#公开资源检查) 确认变化。将新客户端快照另存到工作目录，先按下文比对旧快照，再更新公开资源和该客户端引用的地牢模拟 Worker 及来源信息。
2. 在 [上游配置](../scripts/upstream-config.mjs) 维护客户端来源、日期、版本、摘要、导出映射、环境变量访问特例、图集符号、地牢 Worker 来源与配置符号。单独复核地牢观测插桩及数据和函数签名；快照摘要不匹配、未知依赖或签名不匹配时在生成前停止提取，不能猜测替代公式。
3. 重新生成原始代码子集与摘要清单，审阅差异。仅同步已核验的局部行为时，可保留基础快照并保存补充版本完整资源，按声明原样提取、显式绑定已审阅的原依赖；manifest 分别记录两份来源、摘要、声明范围和绑定关系，不把混合提取标记为全量升级。
4. 同步 [设计索引](../DESIGN.md) 所指向的受影响规则、清单和边界，再调整适配层。
5. 核验角色消息格式、全部导入消费者与角色捕获逻辑，保持桥接和数据协议兼容；协议变化时明确迁移或拒绝规则。通过源码一致性、计算回归、数据完整性和浏览器检查后，更新来源与版本。捕获范围见[角色导入协议](modules/character-import.md)。

### 公开资源检查

运行 `pnpm upstream:check`，或用 `pnpm --silent upstream:check --json` 获取机器可读结果。命令读取游戏官网首页、入口脚本、主程序、中文词典、地牢 Worker 和公开的 `version.json`。正式发布分支核对发布提交标题、分支名及干净工作树；线上为非正式发布分支或脏构建时，仍须核对 `env` 为 `live` 与主程序内嵌提交号，并回退读取经校验中文词典中最新的更新日志版本号。构建版本号与更新日志版本号分别记录。全程不执行远端脚本、不写文件、不访问账号或私有接口，不触发提取、提交或部署。日常 CI 和发布不依赖游戏站点可用性。使用 HTTPS 代理时，可在支持环境代理的 Node.js 版本中设置 `HTTPS_PROXY` 并使用 `NODE_OPTIONS=--use-env-proxy`。

以 [上游配置](../scripts/upstream-config.mjs) 为已审阅基准，对比客户端更新记录版本、四份脚本的地址和 SHA-256。即使版本号或文件名未变，仍检查全部脚本的实际内容。`unchanged` 和 `changed` 均表示检查完成，退出码为 0。变化包含重新打包或回退，不能直接判定业务规则已升级。按报告中的地址另存资源，经人工审阅再更新配置。

网络失败、重定向、响应类型异常、入口不唯一或版本无法识别时非零退出。先检查连接及公开资源格式，不能将失败当作已是最新版本。

### 生成前验证

`pnpm extract` 核对快照摘要、客户端与地牢 Worker 的配对及客户端发布提交与更新记录版本，并按清单校验入口和词典，隔离提取各自的声明以避免压缩符号冲突。随后解析观测 Worker 语法，再在限时子进程中加载本轮提取的候选模块。只使用已审阅的快照。子进程用于限制运行时间，不提供安全沙箱。

[语义检查](../scripts/validate-upstream.mjs) 覆盖主要目录的标识和字段、物品引用、等级经验边界、精通成本、品质与强化编码、初始强化概率、升级产物及材料、分组与主导出的一致性、地牢钥匙和配置规则。校验失败或超时在写入前终止，保留原有三个产物。上游规则确有变化时，先核对原始实现和调用方，再更新相应样例。这些检查只覆盖选定规则，仍需独立计算对照与业务回归。

运行 `node scripts/release-extraction.mjs` 在隔离副本中验证生成结果、重复提取，以及未知快照和错误映射被拒绝后产物保持不变。

### 生成文件写入与恢复

`pnpm extract` 将计算模块、地牢观测 Worker 和清单作为一组写入；`node scripts/extract-icons.mjs` 单独写入图集和索引。每组先暂存全部新内容并备份旧文件，再逐个重命名，最后移走写入目录作为提交点。正常写入失败会回滚，首次生成失败会移除本轮新建的文件。

写入由独立子进程完成。父进程被中断时，已接收完整内容的子进程仍可完成提交；子进程被终止时父进程尝试恢复。两者同时退出时，下一次提取、图集生成、本机服务启动或构建先恢复未提交的写入。也可直接执行 `node scripts/generated-files.mjs` 恢复。若报告仍在写入，请等待该进程结束。恢复失败时保留仓库根目录的 `.upstream-write` 和备份，排除权限或磁盘故障后重试，不要直接删除该目录。

在同一文件系统内生成，避免与其他生成命令、构建或读取产物的服务并行运行。单个文件原子替换，多个路径不保证并发读取时的瞬时一致性。恢复机制针对进程中断，不保证断电后的磁盘持久性。

### 客户端符号比对

使用 Node.js 24，在替换仓库快照前运行。工具仅解析本地源码，不执行游戏、不联网、不写入文件。需要保留报告时自行重定向到独立文件。

```sh
pnpm upstream:diff /tmp/new-client.js
pnpm --silent upstream:diff /tmp/new-client.js --json > /tmp/upstream-diff.json
```

基准默认为 `vendor/game-original.js` 和 `vendor/manifest.json`。可用 `--base <旧客户端路径> --manifest <旧清单路径>` 比对历史版本。基准摘要不符、旧映射缺失声明或解析失败时非零退出。待审项不影响退出状态。

按旧清单的主程序导出和分组逐项比对。入口和中文词典的绑定不参与主程序比对，需按 `chunks` 单独核对。先匹配两侧唯一的 AST 结构，再用已定位的引用者和依赖消除歧义。摘要列出待审项，JSON 提供全部候选、源码位置（从零开始的 UTF-16 偏移，结束位置不包含在内）及直接依赖差异。

- `matched` 表示结构匹配且直接引用对应，`review` 表示存在未定位或改变的直接引用。两者均为候选，不证明传递依赖和业务行为一致。
- `ambiguous` 表示结构有冲突，`unresolved` 表示未找到相同结构，可能是声明变化或删除。两者均不指定新符号。
- 工具无法推断应用应新增或移除哪些导出。地牢 Worker、图集、独立对照映射及实际业务规则仍须分别审阅。确认后再修改提取器并运行 `pnpm extract`。

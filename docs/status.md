# 当前状态与验证入口

<a id="当前功能"></a>

更新日期：2026-12-01。此文件维护已记录的部署基线、本地待发布变更与仍有效的限制；现行功能规则见[设计索引](../DESIGN.md)，历史发布见[报告索引](../reports/README.md)。下述发布结果属于对应候选的既有证据，不表示当前工作树已重新验收。

## 已发布基线

生产为 **1.17.2**，各计算页共用游戏 **1.0.1231** 快照。角色 userscript **2.10.1**、桥接 **2.4**、数据协议 **2**。发布提交 `2b4cd1639b18714009568cfb0616db776f448b5f`。 [生产实验室](https://dvi-lab.pages.dev/) · [精确部署](https://43a06a3c.dvi-lab.pages.dev/)

生产通过 651 项单测。精确部署和生产域名各通过 19 条路由、91 个资源和 36 组浏览器验收。 [发布报告](../reports/v1.17.2-release-2026-11-30.md)

<a id="已发布范围与本地待发布"></a>

## 1.18.0 候选

- **游戏 1.0.1232**。本地候选同步中英文官网使用的客户端和地牢 Worker。地牢新增每人每小时宝箱，并支持后勤精通页和路线资料导入。技能首领按实际投喂工时计入饲首者补剂。精通旧方案仍可应用，旧指标标记为历史。未完成地牢装备按新版交易限制处理，圣诞活动流程不纳入模拟。 [上游资源](technical.md#62-原始代码复用) · [地牢](pages/dungeon.md) · [技能首领](pages/boss-feed.md)
- **1.0.1232 本地验证**。599 项测试通过。独立提取可复现，并拒绝未核验的客户端和 Worker。独立原版对照覆盖 320 个普通战斗样本及采集、制造、强化和预报。本机通过 19 条 HTTP 路由、101 个资源及 40 组页面矩阵。地牢补验覆盖新版双语卡片、模拟生命周期、合成队伍导入和真实 Worker 完成 10,000 次。
- **导航与导入**。桌面展开侧栏和窄屏抽屉共用菜单布局，脚本状态和语言入口靠右。打赏位于物品价格下方，底行提供带手柄线稿的 Deep Vein Idle 邀请链接和语言切换。桌面可收起侧栏，窄屏页顶提供菜单、当前栏目、脚本状态和物品价格快捷入口。脚本安装和更新集中在「导入脚本」弹窗，页内保留角色和队伍导入。 [共用框架](shared.md#21-导航与网址) · [脚本导入](shared.md#导入游戏角色与自动更新)
- **角色与模拟**。战斗、采集和制造把模拟与价格设置移到结果区浮层，自动选仓。强化在内容宽度达到 800px 时按 1∶2 分列。精通保留最优分配面板及 1.17.2 的已保存方案。技能首领采用单列，投喂参数直接显示，标题栏重置涵盖投喂参数、筛选、材料价格和表格状态。 [共用配置](shared.md#战斗采集和制造的角色配置) · [强化](pages/enhancement.md) · [技能首领](pages/boss-feed.md)
- **属性与格式**。统一属性卡数字精度和尾零。战斗显示掉落加成，采集与制造显示经验加成和百分比移动速度。 [数值规则](number-format.md#属性与汇总卡片)
- **地牢与路由**。地牢支持三名战斗成员、两名后勤及队伍导入，使用 1.0.1232 Worker。直接访问 `/dungeon`，暂未加入菜单。角色脚本为 2.11.0，队伍数据协议为 1，个人角色数据协议 2 和桥接 2.4 可继续使用。战斗正式地址为 `/combat`，根路径、`/combat/` 和 `/index.html` 以 308 跳转，未知路径返回 404。 [地牢](pages/dungeon.md) · [路由](shared.md#21-导航与网址)
- **兼容范围**。支持 1.17.2 写出的配置与价格存档。更早的制造订单和配置存档不再读取，价格存储仅支持第 8 版。旧数据不自动删除或改写。 [制造](pages/crafting.md) · [物品价格](modules/item-prices.md#价格快照与更新)
- **候选专项**。制造配置与结果、全局行情、各页价格浮层及独立重置通过本机浏览器专项，覆盖第 8 版价格、锁定零价、行情刷新、制造配置读取和强化两栏分界。共用菜单通过本机 40 组浏览器回归，并在 320px 和 1280px 下核对双语品牌、状态、语言入口对齐、旧版脚本提示和桌面收起状态。打赏与邀请链接通过 8 组双语浏览器专项，覆盖菜单顺序、游戏图标显示、新标签页和打赏弹窗。真实脚本管理器和真实地牢队伍报文仍待验证。

- **窄屏滚动**。修复 741–1000px 下内容栏无法纵向滚动的问题。本机 Chrome 通过 40 组浏览器回归，专项用滚轮核对 740px 与 741px 的滚动区切换，并以触屏模拟核对地牢双栏和 1000px 侧栏分界。尚未做真机触屏验收。 [共用布局](shared.md#22-语言布局与持久化)

后续功能范围见[路线图](roadmap.md)。

## Preview 与历史

**1.18.0** 首轮候选提交 `b8facef` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46562615577)

**1.17.2** 候选提交 `2b4cd16` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46335417671)

**1.17.1** 候选提交 `107e47f` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46279567520)

**1.17.0** 候选提交 `86a831a` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46273229402)

**1.16.0** 候选提交 `9f27977` 发布了技能首领的燃料性价比。生产流水线通过 661 项测试，精确部署和生产别名均验收通过。 [1.16.0 发布](https://github.com/yukixz/deepveinidle-lab/releases/tag/v1.16.0) · [生产流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45968018846)

**1.15.1** 候选提交 `40439b9` 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45963042595)

**1.15.0** 候选提交 511d0cc 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45925264659) · [预览域名](https://preview.dvi-lab.pages.dev/)

**1.14.0** 候选提交 `3417473` 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45846881824) · [Preview 实验室](https://preview.dvi-lab.pages.dev/)

逐版发布、实施和调研证据见[报告索引](../reports/README.md)，更早的验收记录见[验证归档](../reports/validation-history.md)。

## 已知限制

- 真实脚本管理器安装升级、真实账号操作（含多页精通快照）、长时性能及打赏微信扫码支付未验证。安装／更新角色脚本后须刷新游戏和实验室，导入世界增益须使用完整捕获数据，具体要求见[导入协议](technical.md#61-角色导入组件与-userscript-协议)。
- 采集最近点规则来自公开客户端，真实服务端行为未独立核验；规则与证据入口见[采集页面](pages/gathering.md)。制造每配方／品质及两个仓库的选点一致性仍需继续核验，见[原始代码复用](technical.md#62-原始代码复用)。
- 宽泛搜索或大量已定价／已锁定结果仍可能较慢，见[价格弹窗性能调查](../reports/price-dialog-performance-2026-10-16.md)；其中数值是历史测量，不是当前候选的性能保证。
- [早期真实环境验证](../reports/userscript-worker-live-2026-10-14.md)仅覆盖当时的角色／报价保存与只读桥接，不能据此认定当前卡顿或断连已解决。Opera 原生菜单问题仍未实机复现，见[空白反馈排查](../reports/legendary-blank-tab-investigation-2026-10-30.md)。
- 精通搜索不保证全局最优，强化分位数可能触及资源上限；具体边界分别见[精通](pages/mastery.md)与[强化](pages/enhancement.md)设计。

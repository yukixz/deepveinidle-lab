# 当前状态与验证入口

<a id="当前功能"></a>

现行功能见[设计索引](../DESIGN.md)，历史发布见[报告索引](../reports/README.md)。

## 已发布基线

生产为 **1.18.0**，各计算页共用游戏 **1.0.1232** 快照。角色脚本 **2.11.0**、桥接 **2.4**、个人角色协议 **2**、地牢队伍协议 **1**。发布提交 `daef7d4264ee76b26e9d145a933a361ae792a998`。 [生产实验室](https://dvi-lab.pages.dev/combat) · [精确部署](https://2e54b66c.dvi-lab.pages.dev/combat)

<a id="已发布范围与本地待发布"></a>

[1.18.0 发布报告](../reports/v1.18.0-release-2026-12-01.md)

配置兼容以 1.17.2 为基线，价格存档版本为 8。 [变更日志](changelog.md#1180) · [导入协议](technical.md#61-角色导入组件与-userscript-协议) · [价格存档](modules/item-prices.md#价格快照与更新)

## 本地待发布

- 共用游戏快照升级至 1.0.1233，同步[地牢 Worker](pages/dungeon.md#模拟与结果)、[采集选点](pages/gathering.md)和[技能首领整箱结算](pages/boss-feed.md#计算规则)。
- 采集与制造共用[任务升级计算](pages/gathering.md#任务升级计算)。
- 共用弹窗、行情编辑焦点、角色导入提示和双语项目称呼调整，沿用现有存档键和桥接协议。见[共用设计](shared.md)。
- 地牢调整[队伍配置](pages/dungeon.md#队伍配置)、[部分导入](pages/dungeon.md#导入游戏队伍)和[模拟结果](pages/dungeon.md#模拟与结果)。此前 Preview 地牢导入验收的语言断言已在本地修正，远端复验待确认。

## 已知限制

- 真实脚本管理器安装升级、真实账号操作（含多页精通快照及地牢队伍报文）、真机触屏、长时性能及打赏微信扫码支付仍待验证。安装或更新角色脚本后须刷新游戏和实验室，导入世界增益须使用完整捕获数据。 [导入协议](technical.md#61-角色导入组件与-userscript-协议)
- 采集最近点规则来自公开客户端，真实服务端行为未独立核验；规则与证据入口见[采集页面](pages/gathering.md)。制造每配方／品质及两个仓库的选点一致性仍需继续核验，见[原始代码复用](technical.md#62-原始代码复用)。
- 宽泛搜索或大量已定价／已锁定结果仍可能较慢，见[价格弹窗性能调查](../reports/price-dialog-performance-2026-10-16.md)；其中数值是历史测量，不是当前候选的性能保证。
- [早期真实环境验证](../reports/userscript-worker-live-2026-10-14.md)仅覆盖当时的角色／报价保存与只读桥接，不能据此认定当前卡顿或断连已解决。Opera 原生菜单问题仍未实机复现，见[空白反馈排查](../reports/legendary-blank-tab-investigation-2026-10-30.md)。

# 当前状态与验证入口

<a id="当前功能"></a>

更新日期：2026-11-30。此文件维护已记录的部署基线、本地待发布变更与仍有效的限制；现行功能规则见[设计索引](../DESIGN.md)，历史发布见[报告索引](../reports/README.md)。下述发布结果属于对应候选的既有证据，不表示当前工作树已重新验收。

## 已发布基线

生产为 **1.17.2**，各计算页共用游戏 **1.0.1231** 快照。角色 userscript **2.10.1**、桥接 **2.4**、数据协议 **2**。发布提交 `2b4cd1639b18714009568cfb0616db776f448b5f`。 [生产实验室](https://dvi-lab.pages.dev/) · [精确部署](https://43a06a3c.dvi-lab.pages.dev/)

生产通过 651 项单测。精确部署和生产域名各通过 19 条路由、91 个资源和 36 组浏览器验收。 [发布报告](../reports/v1.17.2-release-2026-11-30.md)

<a id="已发布范围与本地待发布"></a>

## 本地待发布

- 战斗、采集、制造桌面端左右独立滚动。角色配置在右栏属性和结果之间，内容区达到 1064px 时，装备与其余配置各排两列。技能等级与按钮成对，装备按 1∶2∶1∶1 排列。精通、家园和特权显示当前加成，战斗食物显示基础与实际恢复量。 [角色配置设计](shared.md#战斗采集和制造的角色配置)
- 六个角色导入页面共用左栏顶部的「脚本连接」。角色配置和模拟配置外层常驻，内部子分组可独立折叠。战斗、采集、制造的导入与自动更新入口位于角色配置标题区。 [共用导入设计](shared.md#导入游戏角色与自动更新)
- 三页按游戏规则自动选仓。旧手动仓库值、显示全部装备偏好和战斗储藏室等级在配置规范化时丢弃。战斗装备按流派筛选，导入清除不匹配装备时提示。精通旧引擎方案继续支持查看与应用，计算指标保留历史标识。
- 制造筛选和强化左右重置断言已迁到现有浏览器专项。历史记录见[制造与强化重置范围验证](../reports/panel-reset-2026-10-15.md)。
- 合并前的角色配置分支通过 586 项本地测试、独立原始计算对照、隔离提取及 36 组浏览器矩阵。各页面相关专项通过。本条记录对应合并前的分支输入。

后续功能范围见[路线图](roadmap.md)。

## Preview 与历史

**1.17.2** 候选提交 `2b4cd16` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46335417671)

**1.17.1** 候选提交 `107e47f` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46279567520)

**1.17.0** 候选提交 `86a831a` 的 Preview 发布与双目标验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/46273229402)

**1.16.0** 候选提交 `9f27977` 发布了技能首领的燃料性价比。生产流水线通过 661 项测试，精确部署和生产别名均验收通过。 [1.16.0 发布](https://github.com/yukixz/deepveinidle-lab/releases/tag/v1.16.0) · [生产流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45968018846)

**1.15.1** 候选提交 `40439b9` 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45963042595)

**1.15.0** 候选提交 511d0cc 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45925264659) · [预览域名](https://preview.dvi-lab.pages.dev/)

**1.14.0** 候选提交 `3417473` 的 Preview 发布与验收通过。 [Preview 流水线](https://github.com/yukixz/deepveinidle-lab/actions/runs/45846881824) · [Preview 实验室](https://preview.dvi-lab.pages.dev/)

逐版发布、实施和调研证据统一从[报告索引](../reports/README.md)查阅；[验证归档](../reports/validation-history.md)保留更早记录，不作为当前规则或本次验证结果。个人调研已迁出项目，保留于本机私有的 `../deepveinidle-play/archives/` 下三组 `local-research-20261023/`、`local-research-20261027/`、`local-research-20261106/` 归档，不纳入源码或发布包。公开源码准备已将 13 个个人评估报告、真实角色复现输入及页面对照文件移出版本库，并移除公开报告中的对应个人读数。本地 6 个开发分支及发布工作树的历史已完成重写，保留 267 个提交；逐提交核对应用源码、测试及构建文件未变，文档引用和 Git 对象完整性检查通过，未重跑应用测试。完整项目及工作树备份已迁至 `../deepveinidle-play/backups/project-backup-20261106/`，包含个人资料，不可随源码分享。本次迁移的 149 个文件（含完整备份包）均按文件大小和 SHA-256 核验一致，迁出后原归档及备份目录已不存在；归档入口和校验清单位于私有目标目录。用户已手动强制推送；2026-11-06 只读核对远端仅有 `main`、无标签，远端 `main` 与本地脱敏提交 `ce96243` 一致。提交作者姓名／邮箱及主动公开的昵称、交流群、赞赏码未在此次个人评估清理中删除；截图此前仅抽查，未完成全部历史图片的逐张隐私复核。

## 已知限制

- 真实脚本管理器安装升级、真实账号操作（含多页精通快照）、长时性能及打赏微信扫码支付未验证。安装／更新角色脚本后须刷新游戏和实验室，导入世界增益须使用完整捕获数据，具体要求见[导入协议](technical.md#61-角色导入组件与-userscript-协议)。
- 采集最近点规则来自公开客户端，真实服务端行为未独立核验；规则与证据入口见[采集页面](pages/gathering.md)。制造每配方／品质及两个仓库的选点一致性仍需继续核验，见[原始代码复用](technical.md#62-原始代码复用)。
- 宽泛搜索或大量已定价／已锁定结果仍可能较慢，见[价格弹窗性能调查](../reports/price-dialog-performance-2026-10-16.md)；其中数值是历史测量，不是当前候选的性能保证。
- [早期真实环境验证](../reports/userscript-worker-live-2026-10-14.md)仅覆盖当时的角色／报价保存与只读桥接，不能据此认定当前卡顿或断连已解决。Opera 原生菜单问题仍未实机复现，见[空白反馈排查](../reports/legendary-blank-tab-investigation-2026-10-30.md)。
- 精通搜索不保证全局最优，强化分位数可能触及资源上限；具体边界分别见[精通](pages/mastery.md)与[强化](pages/enhancement.md)设计。

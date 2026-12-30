# MineWeave

拼好矿（MineWeave）让多人一起购买链上矿机，每个人用自己的钱包持有份额，按份额分享矿机实际到账的收益。用户可以从一份开始，也可以转让份额、凑齐整机，或把符合条件的整机和份额兑换成可交易的算力。

[打开 BSC](https://mineweave.store/) · [打开 X Layer](https://mineweave.store/xlayer/) · [产品演示](https://bingfasamsung-boop.github.io/mineweave-tapeout/) · [中文使用指南](docs/PROJECT.zh-CN.md) · [源码地图](docs/SOURCE-MAP.md) · [合约与部署记录](docs/DEPLOYMENTS.md)

## 从买一份矿机开始

假设一台矿机分成 10 份，你参与了 3 份。拼单成功并完成采购后，你的钱包会收到这台矿机的 3 份链上凭证。假设一次结算实际可分配 20 FAB，结算时你仍持有这 3 份，按 3/10 计算，对应 6 FAB。示例只说明分配方式，矿机产出会变化。

持有期间，你可以继续收取收益，也可以挂单卖出。如果想拿回整机，可以查找同一台矿机的其他份额。凑齐全部份额并满足赎回条件后，即可申请取回对应矿机。

## 两条网络，三种算力

| 网络 | 对应矿机或凭证 | 算力标识 | 网络费 |
| --- | --- | --- | --- |
| BSC | TapeOut、Behemoth 等受支持的 BEM 矿机 | **H** | BNB |
| X Layer | 原生 FAB 矿机 | **FAB-H** | OKB |
| X Layer | 关联 BSC 托管矿机的 X-BEM 凭证 | **X-BEM-H** | OKB |

三种算力分别记账、交易和赎回。FAB 矿机产出 FAB。FMM 可用于支持它的交易市场。查看 FAB 矿机时，请分别核对当前算力、基础算力和可兑换的 FAB-H。

## 在拼好矿可以做什么

| 目标 | 操作入口 | 可以查看或处理 |
| --- | --- | --- |
| 挑选矿机 | 拼单广场 | 浏览 Firsto 等来源的有效报价，按预算试算参与份数，比较单份价格、单位算力成本和费用 |
| 邀请朋友拼单 | 拼单详情 | 分享邀请链接，跟踪募集、采购、份额发放和退款进度 |
| 买入或转让份额 | 份额交易 | 查找同机份额、挂单和求购，查看成交进度与待取回款项 |
| 管理收益 | 我的矿机 → 我的资产 | 查看整机、份额、算力、待办和已到账收益，按今天、昨天、近 7 天或近 30 天汇总 |
| 管理算力 | 我的矿机 → 算力管理 | 存入符合条件的整机或份额，兑换算力、转账、领取收益或查看可赎回库存 |
| 买卖算力 | 算力交易 | 查看买卖盘、预计成交数量、费用、预计实收及剩余挂单 |
| 借入或借出 | P2P 借贷 | 核对抵押物、本金、到期总额和期限，跟进还款及抵押物取回 |
| 跟踪成本 | 我的资产 → 组合 | 记录买入、卖出和费用，查看平均成本、已实现盈亏并导出记录 |

手机与电脑共享业务逻辑，支持中文和英文。首次使用可以先浏览矿机及报价，涉及资产授权和交易时再由本人在钱包中确认。

## 费用、数据和风险

- Firsto 拼单采购成功时，平台按矿机卖价收取 1% 服务费。来源市场费用和链上网络费另计。采购未完成时，按该笔拼单的合约条件处理退款。
- 算力池按符合条件的库存办理兑换，赎回资产可能与原存入资产不同。跨链凭证需要持续核验托管和交付条件。
- 收益只统计已核验记录。历史读取未完成时，累计值仅覆盖已读取范围。挂单能否成交取决于实际流动性。
- 收藏、提醒和组合记录保存在当前浏览器。提醒在查看市场或刷新资产时检查。换设备前请导出组合记录。
- FAB、FMM、X-BEM 代币自动抵押借款仍受估价和风险准入限制。功能可用性以对应网络、资产和合约状态为准。

## MineWeave in English

MineWeave lets people buy a mining NFT together on BSC or X Layer. Each participant holds their own shares and receives a proportional allocation of rewards actually received. Holders can trade shares, consolidate a complete set for redemption, or convert eligible assets into hashrate. BSC H, FAB-H and X-BEM-H have separate pools and order books.

Start in **Group buys** to compare offers and check the funding target. **My miners** brings together holdings, verified income, pending payments and loan deadlines. The trading preview separates the amount fillable now from the remainder that would stay on the book. Portfolio entries and alerts are local to the browser.

## 本地运行与验证

使用 Node.js 22、npm 和 Git。在项目根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run serve
```

打开 [BSC 预览](http://127.0.0.1:8080/miners/) 或 [X Layer 预览](http://127.0.0.1:8080/xlayer/)。预览服务器提供静态页面。BSC 同源业务接口需另行配置网关。

合约与 Firsto 流程可在隔离的本地测试网络验证，无需个人钱包或主网资金。

```sh
npm run test:contracts
npm run test:firsto
```

重新编译 X Layer 合约时，依次运行 `npm run compile:fab`、`npm run compile:rig`、`npm run compile:named:fab`、`npm run compile:named:rig`。测试记录和公开回执不代表独立安全审计，也不覆盖所有主网实付场景。

[项目许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [前端构建说明](mineweave-site/README.md)

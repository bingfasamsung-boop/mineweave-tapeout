# MineWeave component map

All paths start at the repository root. MW30 keeps the original BSC source immutable and applies checked transformations at build time. Both networks share the following UI modules in `mineweave-site/overrides/`.

- `daily.js` provides the portfolio ledger, income windows, local alerts and activity filters.
- `owner-bsc.js` and `owner-x.js` fetch holdings, track incomplete coverage and surface pending actions.
- `discover.js` compares miner costs, tracks saved offers and prepares invitations.
- `market-tools.js` estimates fills against the current book and guides users through cancellation and repricing.
- `official-recovery.js` rechecks official BSC listings when the catalog service stalls. It has no wallet access.

| Component | Source | Check |
| --- | --- | --- |
| Frontend, mobile layout and languages | `mineweave-site/scripts/`, `mineweave-site/overrides/`, `mineweave-site/xlayer/` | `npm run build`, then `npm test` |
| Custody and share ledger | `tapeflow-site-source/dev/miner-coop/contracts/` and `tapeflow-site-source/dev/miner-coop/fresh-v2/` | `npm run compile:rig` |
| Native FAB mining and rewards | `mineweave-site/xlayer/protocol/contracts/FabMiningSource.sol` and `mineweave-site/xlayer/protocol/hashrate/FabHashrate.sol` | `npm run compile:fab` |
| FAB and FMM markets | `mineweave-site/xlayer/protocol/fab-markets.patch` and `mineweave-site/xlayer/protocol/fmm-wallet-bids.patch` | The FAB compiler applies both patches to temporary source copies. |
| Firsto orders, group purchases and refunds | `mineweave-site/xlayer/protocol/firsto/` | `npm run test:firsto` |
| FAB-H and X-BEM-H | `mineweave-site/xlayer/protocol/named-h/` | `npm run test:contracts` |
| Public addresses and recorded checks | `deployments/` and `evidence/` | [Deployment guide](DEPLOYMENTS.md) |

The BSC frontend baseline in `mineweave-site/source-v134/` comes from source commit `d372a5bcec614d0183d0ca9956a30ccfbb85fe91`. The frontend build checks its hashes before applying the overlays. Keep the original file bytes and line endings.

The two compiled contract snapshots live under `mineweave-site/xlayer/protocol/build/`. Check the [live registry](https://mineweave.store/xlayer/business/markets.json) for updated market bindings.

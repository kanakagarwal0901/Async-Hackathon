# SentinelYield

**Autonomous Cross-Protocol DeFi Yield Guardian & Self-Sustaining AI Agent**  
Built for **ENSv2**, **Hedera (Most Profitable Agent & Smartest DeFi Agent)**, and **ParticleCS Bloxchain Protocol**.

SentinelYield discovers real liquidity pools across Sepolia (Aave V3 + `GuardedYieldPool` A/B) and Hedera Testnet (**SaucerSwap V1 DEX `0.0.19264`**), splits deposits for optimal risk-adjusted APY through `SentinelAutopilotVaultV2`, enforces a 5-tier exploit/drain firewall that rescues **100%** of user capital on rapid velocity drains, constrains execution through a **Bloxchain `BasicAccount`**, publishes its live agent card & policy under **`sentinelyield.eth` (ENSv2)**, and sustains itself via **Hedera x402** counterparty fees (`+0.25 HBAR`) minus on-chain compute spend (`-0.01 HBAR`) with every decision anchored to **Hedera Consensus Service (HCS)**.

---

## 1. Architecture Overview

```text
+-----------------------------------------------------------------------------+
|                        Next.js 15 Dashboard (web :3000)                      |
|   Overview · All Pools · Safety & Proofs · Live Demo Lab                     |
+--------------------------------------+--------------------------------------+
                                       | REST / JSON-RPC / A2A / MCP
+--------------------------------------v--------------------------------------+
|                SentinelYield Autonomous Agent (agent :4020)                  |
|                                                                              |
|  [1] ENSv2 Policy & Discovery    -> sentinelyield.eth (Sepolia Resolver)     |
|      - Policy thresholds: policy.max_tvl_drop_pct=50, policy.window_sec=600  |
|      - Discovery: agent.a2a, agent.mcp, agent.registry, agent.payment_assets |
|      - Endpoints: /.well-known/agent.json, /api/a2a, /api/mcp                |
|                                                                              |
|  [2] 5-Tier Risk & Split Engine  -> 100% rescue on rapid/sustained/depeg     |
|      - Scans 18 live pools across Sepolia (Aave V3 + GuardedYieldPool A/B)   |
|      - Splits deposits via SentinelAutopilotVaultV2 (Pool A <-> Pool B)      |
|                                                                              |
|  [3] Bloxchain Firewall          -> BasicAccount 0xbB3c...D1B11 (Sepolia)    |
|      - Multi-actor owner/broadcaster/recovery + GuardController + RBAC       |
|                                                                              |
|  [4] Hedera DeFi & x402 Business -> Account 0.0.11073932 + HCS 0.0.11750161  |
|      - Earns +0.25 HBAR x402 fees from counterparty 0.0.11750162             |
|      - Pays -0.01 HBAR on-chain oracle/telemetry spend -> 0.0.98             |
|      - Executes live HBAR <-> SAUCE swaps on SaucerSwap Testnet (0.0.19264)  |
+-----------------------------------------------------------------------------+
```

---

## 2. How the Agent Makes Decisions

1. **ENSv2 Boot Policy Sync:** At startup and verification, the agent resolves `sentinelyield.eth` via ENSv2 on Sepolia (`agent/src/ensService.ts`), loading `policy.max_tvl_drop_pct` (`50%`) and `policy.window_sec` (`600s`) directly into `PoolAnomalyDetector`.
2. **Dilution-Aware Portfolio Split:** `optimizePortfolioSplit(...)` evaluates pool TVL, utilization, reserve state, and APY slope across healthy vaults and routes user deposits across Pool A and Pool B atomically via `SentinelAutopilotVaultV2` (`0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B`).
3. **5-Tier Exploit & Drain Guard (`100%` Capital Preservation):**
   - `TIER_1_FAST_VELOCITY`: `>= 20%` TVL drop inside `2 minutes` or `<= 10 blocks` -> immediately rescues **100%** of user funds back to their wallet.
   - `TIER_2_SUSTAINED_DRAIN`: `>= 30%` TVL drop over `10 minutes` -> blacklists pool and rescues **100%**.
   - `TIER_3_HARD_CATASTROPHE`: `>= 50%` drop or utilization `>= 98%` -> immediate full exit.
   - `GUARD_4_LIQUIDITY_CRUNCH`: `> 92%` utilization or `> 35%` available cash drop in `5 minutes` -> full exit.
   - `GUARD_5_ORACLE_DEVIATION` & `RESERVE_FROZEN_OR_INACTIVE`: `> 5%` oracle share deviation or reserve freeze -> full exit.
4. **Autonomous Hedera DeFi Execution (`POST /api/hedera/defi-action`):** Inspects live Sepolia market telemetry first; when healthy (`SAFE` majority), allocates `HBAR -> SAUCE` (`0.0.1183558`) on **SaucerSwap V1 Router (`0.0.19264`)**; during stress, unwinds `SAUCE -> HBAR` and logs the reasoning to HCS Topic `0.0.11750161`.

---

## 3. Economic Model (Hedera Most Profitable Agent)

SentinelYield operates its own Hedera Testnet account (`0.0.11073932`, live balance ~`919.68 HBAR`) as a net-positive autonomous risk oracle & DeFi operator:

- **Revenue (`+0.25 HBAR` / call):** External counterparty client `0.0.11750162` settles HTTP `402 Payment Required` fees via `@x402/core` + `@x402/hedera` on `POST /api/x402/protect`.
- **Direct On-Chain Input Costs (`-0.01 HBAR` + `-0.0001 HBAR` HCS):** Each paid check executes a real outbound `TransferTransaction` (`0.01 HBAR` -> `0.0.98`) for telemetry/oracle compute plus immutable audit commits (`X402_LIVE_POOL_ASSESSMENT`, `HEDERA_PNL_LEDGER`, `HEDERA_BONZO_DEFI_ACTION`) to HCS Topic `0.0.11750161`.
- **Net Operating Margin:** **+0.2399 HBAR per cycle (`~96%` gross margin)**, self-funding ongoing monitoring and DeFi operations without builder top-ups.

---

## 4. Sponsor Track Alignment & Live Verified Proofs

### ENSv2 (`sentinelyield.eth` on Ethereum Sepolia)
- **UniversalResolverV2:** `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`
- **SentinelEnsResolver:** `0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`
- **Owner Address:** [`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`](https://sepolia.etherscan.io/address/0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400)
- **Live Text Records Set on Sepolia:**
  - `agent.a2a` (`https://sentinelyield-agent.onrender.com/.well-known/agent.json`): [`0x5d6452...100083`](https://sepolia.etherscan.io/tx/0x5d645269292ba3620cd156a97f34e85116974cee08456c24ed0bcbae00100083)
  - `agent.mcp` (`https://sentinelyield-agent.onrender.com/api/mcp`): [`0x0b716b...424fb`](https://sepolia.etherscan.io/tx/0x0b716be8d5833554c99aec1bed7503c6b04ede2352e4f6b1c5288ff6ba0424fb)
  - `agent.registry`: [`0x03ee05...692731`](https://sepolia.etherscan.io/tx/0x03ee05dfcc0a9c541fec0edec6fa86054d4ea71d0d5d628f4db820eaca692731)
  - `agent.payment_assets`: [`0x19cfc6...ff982`](https://sepolia.etherscan.io/tx/0x19cfc62ae7ee4ef85dcca64fa88353d495013e68854cc338dd03b541410ff982)
  - `agent.operated_accounts`: [`0xcce64b...ea1e7`](https://sepolia.etherscan.io/tx/0xcce64ba950312a1e98d0771d8029397b9635161e72d800ce350231fc1f7ea1e7)

### Hedera — Most Profitable Agent & Smartest DeFi Agent (Hedera Testnet)
- **Agent Hedera Account:** [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932)
- **Counterparty Client Account:** [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162)
- **HCS Audit & P&L Topic:** [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161)
- **Live SaucerSwap DEX Execution (`0.5 HBAR -> 27.506678 SAUCE`):** [`0x4bb98a...3f5dbb`](https://hashscan.io/testnet/transaction/0x4bb98a63e2b1aa7649f18e094501dac10b92cef0fcdfc7d4bc1348ed3d3f5dbb) + HCS [`0.0.11073932@1796555009.632605080`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555009.632605080)
- **Live x402 Counterparty Revenue (`+0.25 HBAR`):** [`0.0.11073932@1796555010.968708211`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555010.968708211)
- **Live On-Chain Oracle/Compute Spend (`-0.01 HBAR`):** [`0.0.11073932@1796555016.386925121`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.386925121)
- **Live HCS P&L Ledger Snapshot (`HEDERA_PNL_LEDGER`):** [`0.0.11073932@1796555016.568543241`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.568543241)

### ParticleCS Bloxchain Protocol (Ethereum Sepolia)
- **Governed `BasicAccount` (`@bloxchain/contracts` + `@bloxchain/sdk`):** [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
- **Live `ALLOWED` On-Chain Execution:** [`0x1aef06...82f55e`](https://sepolia.etherscan.io/tx/0x1aef0635853ac60db5d21432fa777ab482f312abd24a6fb93a6b24415c82f55e)
- **Live `REJECTED` On-Chain Revert:** Blocked rogue caller (`NoPermission: Caller 0x6FB09968970cA432D879448732fBEE2Da92766Dd does not have permission`)
- **Builder Feedback File:** See root-level [`FEEDBACK.md`](FEEDBACK.md) *(note: Bloxchain Builder Feedback Form link references this file)*.

### Deployed Sepolia Contracts
- `MockUSDC`: [`0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798`](https://sepolia.etherscan.io/address/0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798)
- `GuardedYieldPool A`: [`0x20F7DDB8A690593459fBB43B340ACdEc031309fE`](https://sepolia.etherscan.io/address/0x20F7DDB8A690593459fBB43B340ACdEc031309fE)
- `GuardedYieldPool B`: [`0x5De5A212c3198579cF45038DF1CF77348463117A`](https://sepolia.etherscan.io/address/0x5De5A212c3198579cF45038DF1CF77348463117A)
- `SentinelAutopilotVaultV2`: [`0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B`](https://sepolia.etherscan.io/address/0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B)
- `Treasury`: [`0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D`](https://sepolia.etherscan.io/address/0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D)

---

## 5. Local Setup & Verification

```bash
# 1. Contracts tests
cd contracts && npm install && npx hardhat test

# 2. Autonomous Agent (tests + build + run on :4020)
cd ../agent && npm install && npm test && npm run build && npm start

# 3. Frontend (build + run on :3000)
cd ../web && npm install && npm run build && npm start
```

- **Live Web App (Vercel):** [`https://sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app)
- **Live Agent Backend (Render):** [`https://sentinelyield-agent.onrender.com`](https://sentinelyield-agent.onrender.com)
- **Live A2A Agent Card:** [`https://sentinelyield-agent.onrender.com/.well-known/agent.json`](https://sentinelyield-agent.onrender.com/.well-known/agent.json)
- **Live MCP JSON-RPC Endpoint:** `POST https://sentinelyield-agent.onrender.com/api/mcp`

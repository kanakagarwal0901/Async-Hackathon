# SentinelYield

**Autonomous DeFi Yield Optimizer, Exploit-Protection Firewall & Self-Sustaining AI Agent**  
Built for **Hedera (Most Profitable Agent & Smartest DeFi Agent)**, **ENSv2 (`sentinelyield.eth`)**, and **ParticleCS Bloxchain Protocol**.

[![GitHub Repo](https://img.shields.io/badge/GitHub-Public%20Repo-18181b?style=flat-square)](https://github.com/kanakagarwal0901/Async-Hackathon)
[![Live Web App](https://img.shields.io/badge/Live%20Dashboard-Vercel-000000?style=flat-square)](https://sentinelyield-web.vercel.app)
[![Live Agent API](https://img.shields.io/badge/Live%20Agent-Render%20:4020-111113?style=flat-square)](https://sentinelyield-agent.onrender.com/api/health)
[![A2A Agent Card](https://img.shields.io/badge/A2A-agent.json-15803d?style=flat-square)](https://sentinelyield-agent.onrender.com/.well-known/agent.json)
[![Builder Feedback](https://img.shields.io/badge/Bloxchain-FEEDBACK.md-27272a?style=flat-square)](FEEDBACK.md)
[![AI Attribution](https://img.shields.io/badge/Transparency-AI__ATTRIBUTION.md-27272a?style=flat-square)](AI_ATTRIBUTION.md)

SentinelYield watches DeFi lending and yield pools around the clock, splits your deposit across healthy pools for better APY, and pulls **100%** of your funds back to your wallet if a pool starts draining or gets overloaded. Risk rules load live from **ENSv2 (`sentinelyield.eth`)**, agent permissions are locked inside a **Bloxchain `BasicAccount`**, paid risk checks earn net profit on **Hedera via x402** (`+0.25 HBAR` revenue minus `-0.01 HBAR` compute cost), and every guard action and **SaucerSwap** trade is recorded on **Hedera Consensus Service (HCS)**.

---

## Table of Contents

1. [The Problem We Solve](#1-the-problem-we-solve)
2. [Architecture & How SentinelYield Works](#2-architecture--how-sentinelyield-works)
3. [Economic Model (Self-Sustaining Agent P&L)](#3-economic-model-self-sustaining-agent-pl)
4. [Partner Integrations, Feedback & Engineering Comments](#4-partner-integrations-feedback--engineering-comments)
   - [4.1 Hedera — Most Profitable Agent & Smartest DeFi Agent](#41-hedera--most-profitable-agent--smartest-defi-agent)
   - [4.2 ENSv2 (`sentinelyield.eth`)](#42-ensv2-sentinelyieldeth)
   - [4.3 ParticleCS Bloxchain Protocol](#43-particlecs-bloxchain-protocol)
5. [Public Repo, Live Links & Project Files](#5-public-repo-live-links--project-files)
6. [Setup & Quick Verification](#6-setup--quick-verification)

---

## 1. The Problem We Solve

Moving money into DeFi yield pools still comes with four big everyday problems that normal yield bots and manual wallets cannot handle well:

1. **Exploits move faster than people—and differently every time:**  
   Some hacks drain a pool in under `2 minutes` (or within a few blocks). Other problems look like a slow bank run over `10 minutes`, a borrowing spike past `92%` utilization where lenders cannot withdraw cash, or a bad oracle price update. Checking just one fixed TVL number either triggers false alarms or reacts far too late.
2. **Chasing the highest headline APY lowers real returns:**  
   Putting all your funds into whichever vault currently shows the top APY dilutes that pool's rate right away. Users also end up signing separate `approve`, `deposit`, and `withdraw` transactions across multiple pools.
3. **AI agent keys usually have too much power:**  
   In many autonomous crypto demos, the backend holds a regular wallet key that can send tokens anywhere. If that server or key is ever compromised, funds can be drained to an unknown address.
4. **Most AI agents lose money off-chain and hide their decisions:**  
   Agents often pay RPC, compute, and transaction costs out of a builder's pocket without proving they can earn more on-chain than they spend, or leaving a clear audit trail for every move they make.

SentinelYield solves all four together in a working, non-custodial system you can test live today.

---

## 2. Architecture & How SentinelYield Works

```text
+------------------------------------------------------------------------------------+
|                        Next.js 15 Dashboard (web :3000)                            |
|   Overview (Yield & Charts) · All Vaults · Safety & Proofs · Live Demo Lab (A/B)   |
|   Clean Apple Frosted Glass Light/Dark UI · 1-Click Non-Custodial MetaMask Flow    |
+-----------------------------------------+------------------------------------------+
                                          | REST / Wallet Sign / A2A / MCP
+-----------------------------------------v------------------------------------------+
|               SentinelYield Autonomous Engine (agent :4020, Express/TS)            |
|                                                                                    |
|  1. ENSv2 Boot Policy & Discovery               (agent/src/ensService.ts)          |
|     - Reads sentinelyield.eth via UniversalResolverV2 on Sepolia                   |
|     - Loads policy thresholds (50% max drop, 600s window) & A2A/MCP endpoints      |
|                                                                                    |
|  2. Live On-Chain Pool Discovery                (agent/src/poolDiscovery.ts)       |
|     - Queries Aave V3, Compound V3, GuardedYieldPool A/B, and Bonzo Finance live   |
|                                                                                    |
|  3. Smart Split Optimizer & 5-Tier Firewall     (yieldOptimizer.ts / anomaly.ts)   |
|     - Splits deposits across healthy pools after accounting for APY dilution       |
|     - Scans every 25s across 5 defense rules; exits 100% strictly back to `user`   |
|                                                                                    |
|  4. Bloxchain Permission Firewall               (agent/src/bloxchainExecutor.ts)   |
|     - BasicAccount (0xbB3c...D1B11) separates owner / broadcaster / recovery        |
|     - Blocks any contract call or address outside the on-chain whitelist           |
|                                                                                    |
|  5. Hedera x402 Revenue, HCS Logs & DeFi Swaps  (x402Hedera / hedera / bonzo)      |
|     - Charges +0.25 HBAR via x402, spends -0.01 HBAR for compute (+96% margin)     |
|     - Swaps HBAR <-> SAUCE live on SaucerSwap V1 (0.0.19264) & logs to HCS         |
+------------------------------------------------------------------------------------+
```

### Step-by-Step Decision Loop

1. **Reads Policy Live from ENSv2 on Startup:**  
   When the backend starts (`syncPolicyFromEns()` in [`agent/src/server.ts`](agent/src/server.ts)), it resolves `sentinelyield.eth` on Sepolia and loads `policy.max_tvl_drop_pct` (`50%`) and `policy.window_sec` (`600s`) straight into the risk engine. Updating risk limits on-chain updates the agent without touching code.
2. **Discovers Real Pools Directly from Protocol Registries:**  
   [`agent/src/poolDiscovery.ts`](agent/src/poolDiscovery.ts) reads live reserves from on-chain factories and data providers (**Aave V3 Sepolia**, **Compound V3 Comet**, **GuardedYieldPool A/B**, and **Bonzo Finance Hedera Testnet**) with zero hardcoded mock pool lists.
3. **Splits Capital Smartly Across Healthy Vaults:**  
   [`agent/src/yieldOptimizer.ts`](agent/src/yieldOptimizer.ts) (`optimizePortfolioSplit`) simulates how each pool's APY drops as more capital enters (`projectPostDepositApyBps`) across 100 slices, then splits the deposit across healthy vaults in one MetaMask flow via [`SentinelAutopilotVaultV2.sol`](contracts/contracts/SentinelAutopilotVaultV2.sol).
4. **Runs a 5-Tier Exploit & Drain Guard Every 25 Seconds (`100%` Rescue):**  
   [`agent/src/anomalyDetector.ts`](agent/src/anomalyDetector.ts) and [`agent/src/poolMonitor.ts`](agent/src/poolMonitor.ts) inspect `2m / <=10 block`, `5m`, and `10m` windows continuously:

| Defense Rule | What Triggers It | Automated Action | Funds Rescued |
| :--- | :--- | :--- | :---: |
| **`TIER_1_FAST_VELOCITY`** | `>= 15%` TVL or cash drop in `2m` or `<= 10 blocks` | Immediate emergency exit across active user vaults | **100%** |
| **`TIER_2_SUSTAINED_DRAIN`** | `>= 30%` TVL or cash drop in `10m` | Full exit + pool added to blacklist | **100%** |
| **`TIER_3_HARD_CATASTROPHE`** | `>= 50%` TVL drop in `10m` | Immediate full exit + blacklist + `CRITICAL` HCS log | **100%** |
| **`GUARD_4_LIQUIDITY_CRUNCH`** | Utilization `> 92%` **or** `> 35%` cash drop in `5m` | Blocks new deposits & pulls funds out early | **100%** |
| **`GUARD_5_ORACLE_DEVIATION`** | `> 5%` oracle or share-price mismatch | Full exit + blacklist to avoid bad pricing | **100%** |
| **`RESERVE_FROZEN_OR_INACTIVE`** | Pool marked frozen or inactive on-chain | Immediate exit & block | **100%** |

All emergency exits from [`SentinelAutopilotVaultV2.sol`](contracts/contracts/SentinelAutopilotVaultV2.sol) can **only send rescued tokens back to the depositor's own `user` wallet**—never to the agent or any third party—and depositors can withdraw themselves at any time (`userWithdraw(...)`).

---

## 3. Economic Model (Self-Sustaining Agent P&L)

SentinelYield runs its own **Hedera Testnet treasury (`0.0.11073932`)** as a verifiable, cash-flow-positive autonomous service rather than subsidizing backend costs off-chain:

| Ledger Line Item | Mechanism & On-Chain Settlement | Per-Cycle Flow |
| :--- | :--- | :---: |
| **x402 Protection Fee (Revenue)** | External counterparty [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162) settles HTTP `402` checks via `@x402/core` + `@x402/hedera` on `POST /api/x402/protect` | **`+0.2500 HBAR`** |
| **Oracle & Telemetry Compute (Cost)** | Agent signs a real outbound `TransferTransaction` (`-> 0.0.98`) in [`hederaService.ts`](agent/src/hederaService.ts) per assessment | **`-0.0100 HBAR`** |
| **Immutable HCS Audit Commit (Cost)** | Publishes `X402_LIVE_POOL_ASSESSMENT`, `HEDERA_PNL_LEDGER`, and swap telemetry to HCS Topic [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161) | **`~-0.0001 HBAR`** |
| **Net Operating Profit per Cycle** | Tracked live via `GET /api/hedera/pnl`, Mirror Node balance checks, and [`HederaLedgerPanel.tsx`](web/src/components/HederaLedgerPanel.tsx) | **`+0.2399 HBAR (~96% margin)`** |

- **Cross-Chain Yield Upside:** Alongside x402 fee revenue, the agent actively allocates idle HBAR into `SAUCE` on **SaucerSwap V1 (`0.0.19264`)** when Sepolia pools are healthy (`SAFE`) and unwinds back to `HBAR` under stress.
- **UI & Live Exploit Demo:** Explore real-time charts, 1-click MetaMask non-custodial deposits, the 3-step Pool A/B Live Exploit Demo ([`DemoLabPanel.tsx`](web/src/components/DemoLabPanel.tsx)), A2A (`/.well-known/agent.json`), and MCP tools (`/api/mcp`) directly in the web app.

---

## 4. Partner Integrations, Feedback & Engineering Comments

### 4.1 Hedera — Most Profitable Agent & Smartest DeFi Agent

#### Why SentinelYield Needs Hedera (Deep Architectural Role)
Without **Hedera**, SentinelYield would only be a passive Ethereum Sepolia watcher paying its own gas and RPC costs off-chain. Integrating Hedera gives the system three capabilities that high-fee EVM testnets cannot match for a 25-second autonomous loop:
1. **Self-Funding Micro-Payments via Hedera x402:** Charging `+0.25 HBAR` per risk scan while paying `-0.01 HBAR` for compute/telemetry spend leaves a **~96% net margin** (`+0.2399 HBAR`), letting the agent fund itself on-chain instead of relying on manual top-ups.
2. **Permanent Public Audit Trail via HCS:** Every risk alert, x402 P&L ledger snapshot, and swap decision commits immutably to **Hedera Consensus Service Topic `0.0.11750161`** for roughly `0.0001 HBAR` per message.
3. **Real Cross-Chain DeFi Rebalancing via HTS & SaucerSwap:** When Sepolia pools look healthy (`SAFE`), the agent deploys HBAR into `SAUCE` on **SaucerSwap V1 (`0.0.19264`)**; when market stress rises, it exits back into `HBAR` autonomously.

#### What Existed Before vs. Newly Integrated Hedera Services (Backed by Git History)
*(Note: Per [`specs/00-hackathon-compliance.md`](specs/00-hackathon-compliance.md), SentinelYield was started fresh for this hackathon under the Classic track—zero pre-existing proprietary code—and evolved from an Ethereum Sepolia core into a cross-chain Hedera-powered agent across public commits in [`Async-Hackathon`](https://github.com/kanakagarwal0901/Async-Hackathon):)*

| Stage / Commits | What Existed vs. What Changed |
| :--- | :--- |
| **Original Core Build (`6e6d4a6`, `235c855`, `d470fb6`)** | Built core Sepolia contracts (`GuardedYieldPool`, `MockUSDC`), the initial `PoolAnomalyDetector`, and a read-only `93`-line Hedera market poller (`bonzoService.ts`) with **no x402 facilitator, no live counterparty settlement, no outbound compute transfers, and no Hedera DEX swaps**. |
| **New Service: Real `@x402/hedera` Settlement Engine (`453c392`, `e4fc1a8`)** | Added [`agent/src/x402Hedera.ts`](agent/src/x402Hedera.ts) (`ExactHederaScheme`, `x402Facilitator`, `createClientHederaSigner`), wired external counterparty `0.0.11750162` to settle `0.25 HBAR` live on Testnet, added outbound `TransferTransaction` compute spend (`-0.01 HBAR` -> `0.0.98`), and hydrated live HCS topic history (`hederaService.ts` `+49` lines). |
| **New Service: Cross-Chain SaucerSwap V1 & HTS Swaps (`d90cb18`, `4a8d29f`)** | Rebuilt [`agent/src/bonzoService.ts`](agent/src/bonzoService.ts) (`+351` lines in `d90cb18`, `+53` lines in `4a8d29f`) replacing read-only polling with native `@hiero-ledger/sdk` **`TokenAssociateTransaction`** (`WHBAR` `0.0.15058`, `SAUCE` `0.0.1183558`), live **SaucerSwap V1 (`0.0.19264`)** `HBAR <-> SAUCE` swaps via Hashio EVM RPC (`getSafeGasPrice()` + retries), and MCP/A2A P&L endpoints (`get_hedera_pnl`, `get_bonzo_position`). |
| **Production Rollout Beyond Localhost (`81343e5`–`7f3e61e`)** | Added `render.yaml`, deployed public **Render (`:4020`)** and **Vercel** services, and pointed Sepolia ENSv2 `agent.x402_endpoint` directly to the live Render paywall (`https://sentinelyield-agent.onrender.com/api/x402/protect`). |

#### How We Used & Integrated Hedera Tools
- **Self-Hosted HTTP `402` Revenue Loop (`@x402/core` + `@x402/hedera`):**  
  Implemented in [`agent/src/x402Hedera.ts`](agent/src/x402Hedera.ts) and wired to `POST /api/x402/protect` and `POST /api/x402/auto-pay` in [`agent/src/server.ts`](agent/src/server.ts). Callers without a payment header get HTTP `402 Payment Required` (`x402Version: 2`, `ExactHederaScheme`, `hedera:testnet`, `0.25 HBAR` / `25000000 tinybar`). Counterparty account `0.0.11750162` signs using `createClientHederaSigner` + `x402HTTPClient`, and the agent settles it on Hedera Testnet via `x402Facilitator`.
- **On-Chain Profit & Loss Ledger + HCS Audit Trail (`agent/src/hederaService.ts`):**  
  Every paid risk scan leaves verifiable proof of net-positive earnings on Hedera Testnet:
  - **Revenue (`+0.25 HBAR`):** Paid by counterparty [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162) to agent account [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932).
  - **Real Input Spend (`-0.01 HBAR` + HCS fee):** Agent executes a live `TransferTransaction` (`0.01 HBAR` -> `0.0.98`) for oracle/telemetry compute and logs structured events (`X402_LIVE_POOL_ASSESSMENT`, `HEDERA_PNL_LEDGER`, `HEDERA_BONZO_DEFI_ACTION`) to HCS Topic [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161).
  - **Net Margin:** **+0.2399 HBAR per paid check (~96% operating margin)**.
- **Autonomous Hedera DeFi Swaps & Lending Discovery (`agent/src/bonzoService.ts` & `agent/src/poolDiscovery.ts`):**  
  Before acting on Hedera, the agent checks live Sepolia market health. When markets are `SAFE`, it swaps `HBAR -> SAUCE` (`0.0.1183558`) on **SaucerSwap V1 Router (`0.0.19264`)** via Hashio EVM RPC (`POST /api/hedera/defi-action`); when risk climbs, it unwinds `SAUCE -> HBAR` and logs the decision to HCS. `poolDiscovery.ts` also queries live reserve data from **Bonzo Finance** (`0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024`). Live HBAR balances are read from Hedera Mirror Node (`testnet.mirrornode.hedera.com`) and shown in [`HederaLedgerPanel.tsx`](web/src/components/HederaLedgerPanel.tsx).

#### Live Deployment & Verified On-Chain Proofs Beyond Localhost
- **Public Production Services:** Live Web App on Vercel ([`sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app)), live Agent API on Render ([`sentinelyield-agent.onrender.com`](https://sentinelyield-agent.onrender.com)), and live ENSv2 `agent.x402_endpoint` updated on-chain in commit `7f3e61e`.
- **Hedera Accounts & Audit Stream:** Agent Account [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932) | Counterparty Client [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162) | HCS Topic [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161)
- **Live SaucerSwap Swap (`0.5 HBAR -> 27.506678 SAUCE`):** [`0x4bb98a...3f5dbb`](https://hashscan.io/testnet/transaction/0x4bb98a63e2b1aa7649f18e094501dac10b92cef0fcdfc7d4bc1348ed3d3f5dbb) + HCS Log [`0.0.11073932@1796555009.632605080`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555009.632605080)
- **Live x402 Counterparty Payment (`+0.25 HBAR`):** [`0.0.11073932@1796555010.968708211`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555010.968708211)
- **Live Compute Input Spend (`-0.01 HBAR`):** [`0.0.11073932@1796555016.386925121`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.386925121)
- **Live HCS P&L Snapshot (`HEDERA_PNL_LEDGER`):** [`0.0.11073932@1796555016.568543241`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.568543241)

#### Developer Feedback & Comments (Hedera)
- **What Worked Well:** `@x402/hedera` settled payments in just a few seconds with `ExactHederaScheme`, and HCS made every profit/loss entry and risk warning cheap (`~0.0001 HBAR`) and easy to inspect on HashScan. Pairing Mirror Node reads with Hashio JSON-RPC let a single Node service manage both native Hedera and EVM DEX calls cleanly.
- **Friction Points We Ran Into:**
  1. **Intermittent Hashio `eth_gasPrice` Failures:** Hashio testnet occasionally threw `"Failed to retrieve gas price"` or `429` errors mid-swap. In [`agent/src/bonzoService.ts`](agent/src/bonzoService.ts), we added `getSafeGasPrice()` (safe fallback to `2_200_000_000_000n`) and `writeContractWithRetry()` so swaps stay reliable.
  2. **Key Format Differences Across Libraries:** `@hiero-ledger/sdk`, `@x402/hedera`, and `viem` each handle DER (`302e...`), raw 64-char hex, and `0x`-prefixed ECDSA keys differently, so we had to write custom parsers (`parseHederaKey`, `getEvmPrivateKey`) to keep one key working across all flows.
  3. **HTS Token Association Before EVM DEX Swaps:** Executing an EVM swap on SaucerSwap fails unless the Hedera account already associated `WHBAR` (`0.0.15058`) and `SAUCE` (`0.0.1183558`) via native `@hiero-ledger/sdk` `TokenAssociateTransaction`, which added extra cross-SDK setup in `ensureTokensAssociated()`.
- **Comment / Suggestion:** Shipping an official `viem`-friendly key helper in `@x402/hedera` and clearer examples on pre-associating HTS tokens before EVM router swaps would save developers a lot of trial and error.

#### Post-Hackathon Hedera Roadmap
1. **Hedera Mainnet Rollout & Live Bonzo Supply Vaults:** Move the x402 facilitator, HCS risk stream, and rebalancing router onto `hedera:mainnet`, adding direct Bonzo Finance supply/withdraw positions alongside SaucerSwap V2 liquidity routing.
2. **Paid Third-Party Agent Subscriptions (`x402` + A2A/MCP):** Open `https://sentinelyield-agent.onrender.com/api/x402/protect` and `/api/mcp` so external wallets, DAO treasuries, and partner AI agents can buy continuous pool-drain alerts on-demand using HBAR or Hedera USDC.
3. **Cross-Chain HCS Proof Attestations:** Use verified HCS sequence proofs from Hedera as pre-execution safety checks before multi-chain vaults on Base, Arbitrum, and Ethereum deploy idle user liquidity.

---

### 4.2 ENSv2 (`sentinelyield.eth`)

#### Why SentinelYield Needs ENSv2 (Not a Cosmetic Name Tag)
Without **ENSv2**, SentinelYield would be a closed server with hidden config values and disconnected wallets on Ethereum and Hedera. By making **`sentinelyield.eth`** our live on-chain control plane—always resolved cleanly through canonical **ENSv2 `UniversalResolverV2`** (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) with zero hardcoded fallbacks—ENSv2 powers three real functions the system cannot run properly without:

1. **Verifiable Identity Across Two Blockchains:** Instead of trusting a random URL or copying raw hex addresses, anyone (or any partner agent) can resolve `sentinelyield.eth` to verify the exact Sepolia `Bloxchain BasicAccount` (`0xbB3c...D1B11`), `Treasury` (`0xFAa4...605D`), and Hedera Testnet account (`0.0.11073932`) tied to this agent (`agent.operated_accounts` & `agent.registry`).
2. **Instant Agent Discovery (`A2A`, `MCP`, and `x402` Paywall):** Other AI agents only need the human-readable name `sentinelyield.eth`. One batched query discovers our live **A2A Agent Card** (`/.well-known/agent.json`), our live **MCP JSON-RPC server** (`/api/mcp`), and our paid **Hedera x402 endpoint** (`/api/x402/protect`) along with accepted payment assets (`HBAR, mUSDC`).
3. **Public On-Chain Risk Rules (`policy.*`):** On boot (`syncPolicyFromEns()` in [`agent/src/server.ts`](agent/src/server.ts)), the backend resolves `policy.max_tvl_drop_pct` (`50`) and `policy.window_sec` (`600`) from Ethereum Sepolia and loads them straight into `PoolAnomalyDetector` before scanning begins. Depositors can audit active protection rules directly on-chain rather than trusting hidden `.env` settings.

#### How ENSv2 Grew Across Our Architecture (Zero-Hardcode Engineering)
- **On-Chain Registration & Custom ENSIP-10 Resolver (`0b9dbaf`):** Registered `sentinelyield.eth` via Sepolia ENSv2 `ETHRegistrar` (`0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3`) in [`setup-ensv2.mts`](contracts/scripts/setup-ensv2.mts) and deployed [`SentinelEnsResolver.sol`](contracts/contracts/SentinelEnsResolver.sol) (`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`), implementing `resolve(bytes,bytes)` (ENSIP-10), `text(bytes32,string)` (ENSIP-5), and `addr(bytes32,uint256)` (ENSIP-9) so `UniversalResolverV2` routes queries directly to it.
- **Zero Hardcodes & Boot Policy Binding (`8d94f7b`, `e4fc1a8`):** Removed all fallback/hardcoded target defaults and batched all 13 live ENS queries via `Promise.all` inside [`agent/src/ensService.ts`](agent/src/ensService.ts) and [`web/src/app/api/ens/resolve/route.ts`](web/src/app/api/ens/resolve/route.ts), wiring boot-time risk threshold sync (`syncPolicyFromEns()`).
- **Live A2A, MCP & Production Endpoint Binding (`d90cb18`, `1cad5dd`, `7f3e61e`):** Parameterized [`update-ensv2-records.mts`](contracts/scripts/update-ensv2-records.mts) so `sentinelyield.eth` on Sepolia points directly to our live public Render deployment (`https://sentinelyield-agent.onrender.com`)—exposing live A2A, MCP, `x402`, and multi-chain account ownership to the public web dashboard ([`EnsGuardrailPanel.tsx`](web/src/components/EnsGuardrailPanel.tsx)) and MCP tool `get_ens_identity`.

#### Live ENSv2 Text Records & On-Chain Proofs (Sepolia)
- **UniversalResolverV2:** `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`
- **SentinelEnsResolver:** [`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`](https://sepolia.etherscan.io/address/0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf)
- **Owner Address:** [`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`](https://sepolia.etherscan.io/address/0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400)

| ENSv2 Key on `sentinelyield.eth` | What It Powers Live | Verified Sepolia Proof |
| :--- | :--- | :--- |
| **`policy.max_tvl_drop_pct` / `policy.window_sec`** | Sets `50%` / `600s` risk trigger dynamically on agent boot (`syncPolicyFromEns`) | Set via [`setup-ensv2.mts`](contracts/scripts/setup-ensv2.mts) & read live via `UniversalResolverV2` |
| **`agent.a2a`** | Discovers live A2A Agent Card (`https://sentinelyield-agent.onrender.com/.well-known/agent.json`) | [`0x5d6452...100083`](https://sepolia.etherscan.io/tx/0x5d645269292ba3620cd156a97f34e85116974cee08456c24ed0bcbae00100083) |
| **`agent.mcp`** | Discovers live JSON-RPC 2.0 MCP server (`https://sentinelyield-agent.onrender.com/api/mcp`) | [`0x0b716b...424fb`](https://sepolia.etherscan.io/tx/0x0b716be8d5833554c99aec1bed7503c6b04ede2352e4f6b1c5288ff6ba0424fb) |
| **`agent.x402_endpoint`** | Points callers to the live Hedera x402 paywall (`/api/x402/protect`) | Updated live in commit [`7f3e61e`](https://github.com/kanakagarwal0901/Async-Hackathon/commit/7f3e61e) |
| **`agent.registry`** | Publishes verified HCS Topic (`0.0.11750161`) & Bloxchain `BasicAccount` (`0xbB3c...D1B11`) | [`0x03ee05...692731`](https://sepolia.etherscan.io/tx/0x03ee05dfcc0a9c541fec0edec6fa86054d4ea71d0d5d628f4db820eaca692731) |
| **`agent.payment_assets`** | Tells external agents how to pay (`HBAR` on Hedera Testnet, `mUSDC` on Sepolia) | [`0x19cfc6...ff982`](https://sepolia.etherscan.io/tx/0x19cfc62ae7ee4ef85dcca64fa88353d495013e68854cc338dd03b541410ff982) |
| **`agent.operated_accounts`** | Cryptographically binds Sepolia Bloxchain, Treasury, and Hedera `0.0.11073932` together | [`0xcce64b...ea1e7`](https://sepolia.etherscan.io/tx/0xcce64ba950312a1e98d0771d8029397b9635161e72d800ce350231fc1f7ea1e7) |

#### Live ENSv2 Demo Beyond Localhost (Zero Hardcoded Values)
- Click **Verify** inside **Safety & Proofs** on the live dashboard ([`sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app)) or run `GET /api/ens/resolve?name=sentinelyield.eth` on the live Render backend: both resolve live Sepolia state straight through `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) every single time.
- Try typing any other `.eth` name into the **ENSv2 Identity & A2A/MCP** lookup box—the UI dynamically resolves its real on-chain address and agent records with zero static overrides.

#### Developer Feedback & Comments (ENSv2)
- **What Worked Well:** Using `viem`'s `getEnsAddress` and `getEnsText` against `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) with HTTP batching (`Promise.all` across 13 lookups) made live runtime discovery fast and dependable. Writing `SentinelEnsResolver.sol` with ENSIP-10 `resolve(bytes,bytes)` let us serve custom `policy.*` and `agent.*` metadata cleanly without fighting complex wrappers.
- **Friction Points We Ran Into:**
  1. **Sepolia Testnet Registration Flow (`setup-ensv2.mts`):** Programmatic registration through ENSv2 `ETHRegistrar` required pricing queries in Circle Sepolia USDC, swapping WETH -> USDC on Uniswap V3 Router02 if a wallet lacked USDC, sending `commit()`, waiting 65s for commitment maturity, and calling `register()`. That makes automated onboarding scripts surprisingly heavy.
  2. **No Official Key Standard Yet for AI Agents:** Because teams invent slightly different keys (`agent.a2a`, `agent.mcp`, `agent.x402_endpoint`, `policy.*`, `agent.operated_accounts`), resolver clients currently have to fetch a dozen text keys individually instead of reading one standardized manifest.
- **Comment / Suggestion:** Shipping an official TypeScript onboarding helper for ENSv2 testnet commit/register plus an ENSIP standard schema for AI agents (`a2a`, `mcp`, `x402`, `policy`) would make agent-to-agent discovery plug-and-play across teams.

#### Why ENSv2 Matters Long-Term (Post-Hackathon Plan)
1. **Subnames per Strategy Vault:** Issue human-readable ENSv2 subnames (`stable-guard.sentinelyield.eth`, `high-yield.sentinelyield.eth`) so each strategy has its own on-chain risk rules and audit links.
2. **Governance-Controlled Policy Upgrades:** Delegate ownership of `sentinelyield.eth` to a multi-sig or DAO so community votes directly update `policy.max_tvl_drop_pct` and `policy.window_sec` across every running guardian node without shipping new server code.
3. **Agent Reputation & Discovery Directory:** Let external AI agents discover, verify payment accounts, check HCS audit registries, and pay SentinelYield using nothing except `sentinelyield.eth`.

---

### 4.3 ParticleCS Bloxchain Protocol

#### Why SentinelYield Needs ParticleCS Bloxchain
Without **ParticleCS Bloxchain**, an autonomous DeFi agent runs on a raw private key that can approve or transfer funds anywhere if the backend is ever hacked or misbehaves. Integrating `@bloxchain/contracts` and `@bloxchain/sdk` gives SentinelYield an **on-chain permission firewall (`BasicAccount`)** that makes unauthorized drains mathematically impossible at the smart-contract level—no matter what our off-chain code or AI decides.

#### What ParticleCS Contributed & Bloxchain Directions We Built With
Using ParticleCS's official **Sepolia `BasicFactory`**, **`BasicAccount`**, **`GuardController`**, **`RuntimeRBAC`**, **`MetaTransactionSigner`**, and **`explainError(...)`**, we explored and applied all four core Bloxchain design patterns:

1. **Multi-Actor Accounts (`owner` / `broadcaster` / `recovery`):**  
   In [`contracts/scripts/setup-bloxchain.mts`](contracts/scripts/setup-bloxchain.mts), we minted a live **`BasicAccount`** ([`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)) with permissions split across three distinct actors: human **`owner`** (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`), automated **`broadcaster`** (submits agent meta-transactions), and **`recovery`** (safety fallback). No single wallet holds unchecked control.
2. **Coordinated Account Architecture Across Treasuries & Chains:**  
   Instead of putting every function in one hot EOA, our governed Bloxchain **`BasicAccount`** (`0xbB3c...D1B11`), non-custodial **`SentinelAutopilotVaultV2`** (`0xf1dB...836B`), Demo **`Treasury`** (`0xFAa4...605D`), and Hedera operator account (`0.0.11073932`) coordinate across Sepolia and Hedera—linked together on-chain inside ENSv2 (`agent.operated_accounts`) and `agent.registry`. *(Next step post-hackathon: deploy dedicated Bloxchain `BasicAccount`s for each strategy vault and treasury into a full multi-Account fleet.)*
3. **Review-Before-Settle & Rule-Gated Execution Flows:**  
   We configured our `BasicAccount` with an **`86,400s` (24-hour) `timeLockPeriodSec`** alongside pre-registered `GuardController` + `RuntimeRBAC` rules ([`setup-bloxchain.mts`](contracts/scripts/setup-bloxchain.mts)). Routine, safe pool actions (`approve(address,uint256)` on `MockUSDC`, plus `deposit(uint256)`, `withdraw(uint256)`, and `emergencyWithdraw()` strictly on whitelisted `GuardedYieldPool` A/B) execute cleanly via EIP-712 `MetaTransactionSigner` (`SIGN_META_REQUEST_AND_APPROVE` -> `requestAndApproveExecution`). Any unapproved function or sensitive ownership/rule change stays blocked or subject to review/timelock rather than settling blindly.
4. **Composable Stack (DeFi + Identity + Guardrails + Payments):**  
   SentinelYield plugs Bloxchain guardrails directly into live DeFi (`GuardedYieldPool` A/B & `MockUSDC`), **ENSv2 identity** (`sentinelyield.eth` publishes `agent.bloxchain_account`), and **Hedera x402 payments** (risk scans paid in HBAR route Sepolia execution through Bloxchain's on-chain whitelist).

#### Evolution Across Git Commits & Dynamic On-Chain Whitelist Check
- **`235c855` -> `8eb6407`:** Registered official Sepolia Bloxchain deployment addresses, split `owner`/`broadcaster`/`recovery` keys, whitelisted Pool A/B + `MockUSDC`, and proved both `ALLOWED` and `REJECTED` transactions on-chain.
- **`453c392` -> `8d94f7b` -> `d90cb18`:** Built [`agent/src/bloxchainExecutor.ts`](agent/src/bloxchainExecutor.ts), removed all hardcoded target fallbacks so `BloxchainPoolExecutor` calls `guard.getFunctionWhitelistTargets(...)` **live from Sepolia** before every test, added human-readable revert parsing via `explainError(...)`, and exposed live test controls in [`EnsGuardrailPanel.tsx`](web/src/components/EnsGuardrailPanel.tsx).

#### Live Verified Bloxchain Proofs Beyond Localhost
- **Governed `BasicAccount`:** [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
- **Live `ALLOWED` Execution Proof (`approve` on whitelisted `MockUSDC`):** [`0x1aef06...82f55e`](https://sepolia.etherscan.io/tx/0x1aef0635853ac60db5d21432fa777ab482f312abd24a6fb93a6b24415c82f55e)
- **Live `REJECTED` Rogue Call Proof (`transfer(0x...dEaD, 1000)` blocked on-chain):** `NoPermission: Caller 0x6FB09968970cA432D879448732fBEE2Da92766Dd does not have permission`
- **Try It Live:** Open **Safety & Proofs** on [`sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app) and click **Test Allowed Move** vs **Test Blocked Move** (`POST /api/bloxchain/test`).
- **Full Builder Feedback File:** See root-level [`FEEDBACK.md`](FEEDBACK.md) *(linked in our Bloxchain Builder Feedback submission)*.

#### Developer Feedback & Long-Term Bloxchain Plan ([`FEEDBACK.md`](FEEDBACK.md))
- **What Worked Well:** Splitting `owner`/`broadcaster`/`recovery` roles gave clear protection against agent key compromise, `MetaTransactionSigner` mapped smoothly onto our automated loop, and `explainError(...)` quickly translated raw revert bytes into readable permission messages.
- **Concrete SDK Feedback & Suggestions (full details in [`FEEDBACK.md`](FEEDBACK.md)):**
  1. Export typed factory/deployment constants straight from `@bloxchain/sdk` instead of reading `node_modules/@bloxchain/contracts/official-deployed-addresses.json` from the filesystem.
  2. Provide a one-call policy builder (`account.allow(role).call(target, sig)`) combining `GuardController` whitelist registration and `RuntimeRBAC` bitmap setup in a single transaction.
  3. Clarify docs comparing instant `SIGN_META_REQUEST_AND_APPROVE` vs 2-step `executeWithTimeLock` hold flows, add `.simulateGuardedCall(...)`, and allow gas multipliers in `GuardController` helpers for 25s agent loops.
- **What Comes Next:** Expand from one governed `BasicAccount` into a coordinated multi-account fleet across Aave V3, Compound V3, and Treasury vaults with dedicated `executeWithTimeLock` human sign-off for high-value rebalances.

---

## 5. Public Repo, Live Links & Project Files

### Public Repository & Live Deployments
- **Public GitHub Repository:** [`https://github.com/kanakagarwal0901/Async-Hackathon`](https://github.com/kanakagarwal0901/Async-Hackathon)
- **Web Dashboard (Vercel):** [`https://sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app)
- **Agent Backend (Render):** [`https://sentinelyield-agent.onrender.com`](https://sentinelyield-agent.onrender.com)
- **A2A Agent Card (`GET`):** [`https://sentinelyield-agent.onrender.com/.well-known/agent.json`](https://sentinelyield-agent.onrender.com/.well-known/agent.json) *(also `/api/a2a`)*
- **MCP Endpoint (`POST` JSON-RPC 2.0):** `https://sentinelyield-agent.onrender.com/api/mcp` *(tools: `get_pool_health`, `get_ens_identity`, `get_hedera_pnl`, `get_bonzo_position`)*
- **x402 Protected Endpoint (`POST`):** `https://sentinelyield-agent.onrender.com/api/x402/protect`

### Verified Ethereum Sepolia Smart Contracts
- `MockUSDC`: [`0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798`](https://sepolia.etherscan.io/address/0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798)
- `GuardedYieldPool A`: [`0x20F7DDB8A690593459fBB43B340ACdEc031309fE`](https://sepolia.etherscan.io/address/0x20F7DDB8A690593459fBB43B340ACdEc031309fE)
- `GuardedYieldPool B`: [`0x5De5A212c3198579cF45038DF1CF77348463117A`](https://sepolia.etherscan.io/address/0x5De5A212c3198579cF45038DF1CF77348463117A)
- `SentinelAutopilotVaultV2`: [`0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B`](https://sepolia.etherscan.io/address/0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B)
- `Treasury` (Restores Demo Pool Liquidity): [`0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D`](https://sepolia.etherscan.io/address/0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D)
- `SentinelEnsResolver`: [`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`](https://sepolia.etherscan.io/address/0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf)
- `Bloxchain BasicAccount`: [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)

### Repository Structure
```text
.
├── contracts/                   # Hardhat Solidity contracts, tests & Sepolia setup scripts
│   ├── contracts/               # SentinelAutopilotVaultV2, GuardedYieldPool, SentinelEnsResolver, MockUSDC
│   ├── scripts/                 # deploy-pools, deploy-upgraded-pools, deploy-autopilot-vault(-v2),
│   │                            # setup-bloxchain, setup-ensv2, update-ensv2-records
│   └── test/                    # GuardedYieldPool.test.ts, SentinelAutopilotVault.test.ts, SentinelAutopilotVaultV2.test.ts
├── agent/                       # Autonomous TypeScript/Express service (:4020)
│   ├── src/                     # server, anomalyDetector, yieldOptimizer, poolDiscovery, poolMonitor, autopilotService,
│   │                            # ensService, bloxchainExecutor, hederaService, x402Hedera, bonzoService, realStaker
│   ├── scripts/                 # setup-hedera.ts
│   └── test/                    # anomalyDetector.test.ts, yieldOptimizer.test.ts
├── web/                         # Next.js 15 / React 19 dashboard (:3000)
│   └── src/
│       ├── app/                 # page.tsx, globals.css, /api/ens/resolve, /api/network/live
│       └── components/          # AppleNav, AppleProductTour, DemoLabPanel, EnsGuardrailPanel, HederaLedgerPanel, TvlVelocityChart
├── specs/                       # Spec-driven engineering docs (00-hackathon-compliance.md, 01-option-b-architecture.md)
├── FEEDBACK.md                  # ParticleCS Bloxchain Protocol builder feedback
├── AI_ATTRIBUTION.md            # Transparent human + AI development attribution
└── render.yaml                  # Multi-service Render deployment blueprint
```

---

## 6. Setup & Quick Verification

### 2-Minute Live Verification Walkthrough (No Local Setup Needed)
1. **Open the Live Dashboard:** Visit [`https://sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app) and connect MetaMask on Ethereum Sepolia (optional—all live telemetry works in read-only mode too).
2. **Test Multi-Pool Autopilot & Auto-Split:** On **Overview**, pick a token and amount to preview the dilution-aware APY split across healthy pools and deploy via `SentinelAutopilotVaultV2` in one flow.
3. **Trigger a Real Exploit & `100%` Rescue:** Switch to **Live Demo**, run the 3-step Pool A/B crash test to watch an on-chain Sepolia drain get caught by the 25s watchdog—returning **100%** of Vault funds to your wallet and auto-restoring demo liquidity from Treasury.
4. **Verify All Three Partner Integrations Live:** Open **Safety & Proofs** to click **Verify** on `sentinelyield.eth` (ENSv2), click **Test Allowed Move** vs **Test Blocked Move** (ParticleCS Bloxchain `BasicAccount`), click **Run Paid x402 Check** (`+0.25 HBAR` -> `-0.01 HBAR` net profit), and execute a live **Hedera SaucerSwap** swap logged to HCS Topic `0.0.11750161`.

### Run Locally From Scratch

Copy and fill out the `.env` templates from [`contracts/.env.example`](contracts/.env.example), [`agent/.env.example`](agent/.env.example), and [`web/.env.local.example`](web/.env.local.example), then run:

```bash
# 1. Contracts: compile & run unit tests
cd contracts && npm install && npx hardhat test

# 2. Agent: run tests, type-check & start on :4020
cd ../agent && npm install && npm test && npm run build && npm start

# 3. Frontend: build & start Next.js 15 dashboard on :3000
cd ../web && npm install && npm run build && npm start
```

### Quick Live Endpoint Checks
```bash
# Health check & live capabilities
curl -s http://localhost:4020/api/health

# Live ENSv2 resolution
curl -s "http://localhost:4020/api/ens/resolve?name=sentinelyield.eth"

# Live A2A Agent Card & MCP Tool List
curl -s http://localhost:4020/.well-known/agent.json
curl -s -X POST http://localhost:4020/api/mcp -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

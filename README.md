# SentinelYield

**Autonomous Cross-Protocol DeFi Yield Guardian, Multi-Layer Risk Firewall & Self-Sustaining AI Agent**  
Built for **ENSv2 (`sentinelyield.eth`)**, **Hedera (Most Profitable Agent & Smartest DeFi Agent)**, and **ParticleCS Bloxchain Protocol**.

[![Live Web App](https://img.shields.io/badge/Live%20Dashboard-Vercel-000000?style=flat-square)](https://sentinelyield-web.vercel.app)
[![Live Agent API](https://img.shields.io/badge/Live%20Agent-Render%20:4020-111113?style=flat-square)](https://sentinelyield-agent.onrender.com/api/health)
[![A2A Agent Card](https://img.shields.io/badge/A2A-agent.json-15803d?style=flat-square)](https://sentinelyield-agent.onrender.com/.well-known/agent.json)
[![Builder Feedback](https://img.shields.io/badge/Bloxchain-FEEDBACK.md-27272a?style=flat-square)](FEEDBACK.md)
[![AI Attribution](https://img.shields.io/badge/Transparency-AI__ATTRIBUTION.md-27272a?style=flat-square)](AI_ATTRIBUTION.md)

SentinelYield protects DeFi capital from fast-velocity exploits, slow liquidity bank runs, utilization crunches, and oracle manipulation—while automatically optimizing yield across live protocols and sustaining its own compute costs on-chain. Every policy threshold resolves live from **ENSv2**, every sensitive EVM execution is bounded by a **Bloxchain `BasicAccount`**, every counterparty risk scan earns verifiable **Hedera x402** fees (`+0.25 HBAR`) net of real on-chain oracle/audit spend (`~96%` gross margin), and live Hedera market rebalancing swaps directly on **SaucerSwap V1 (`0.0.19264`)** with immutable telemetry anchored to **Hedera Consensus Service (HCS)**.

---

## Table of Contents

1. [The Complex Problem We Solve](#1-the-complex-problem-we-solve)
2. [Sophisticated Multi-Layer Architecture](#2-sophisticated-multi-layer-architecture)
3. [How Decision-Making & Capital Preservation Work](#3-how-decision-making--capital-preservation-work)
4. [Partner Prize Integrations, Feedback & Engineering Comments](#4-partner-prize-integrations-feedback--engineering-comments)
   - [4.1 Hedera — Most Profitable Agent & Smartest DeFi Agent](#41-hedera--most-profitable-agent--smartest-defi-agent)
   - [4.2 ENSv2 (`sentinelyield.eth`)](#42-ensv2-sentinelyieldeth)
   - [4.3 ParticleCS Bloxchain Protocol](#43-particlecs-bloxchain-protocol)
5. [Hackathon Judging Criteria Alignment](#5-hackathon-judging-criteria-alignment)
6. [Deployed Contracts, Endpoints & Repository Map](#6-deployed-contracts-endpoints--repository-map)
7. [Local Setup & Verification](#7-local-setup--verification)

---

## 1. The Complex Problem We Solve

Modern DeFi yield aggregators and autonomous agents fail at four coupled systemic failure modes that simple APY bots or manual multi-sigs cannot solve:

1. **Multi-Vector Liquidity & Exploit Velocity Asymmetry:**  
   Protocol exploits drain cash within seconds or a few blocks (`>=15%` TVL drop in `<2 minutes`), whereas slow bank runs bleed out over `10 minutes`, and borrowing crunches lock depositors out (`>92%` utilization) even before nominal `totalAssets()` visibly collapses. Single static TVL thresholds either false-trigger on routine withdrawals or react hours after liquidity hits zero.
2. **APY Dilution Blindness & Multi-Tx Custody Friction:**  
   Sending an entire deposit blindly into whichever pool currently advertises the highest headline APY crushes marginal yield due to TVL/utilization dilution—while forcing retail users to sign repeated `approve` + multi-pool `deposit` + `withdraw` transactions across protocols.
3. **Unbounded Autonomous Key Blast Radius:**  
   Most "AI DeFi agents" hold a raw EOA private key with unrestricted transfer rights. If the agent prompt, API dependency, or host runtime is compromised, an attacker can sweep funds to an arbitrary destination (`0x...dEaD`).
4. **Opaque, Money-Losing Agent Economics:**  
   Demo agents typically subsidize RPC, gas, and LLM/oracle fees off-chain with no verifiable proof that the agent generates positive unit economics (`revenue > on-chain operating cost`) or immutable auditability of why a rebalance or rescue occurred.

SentinelYield solves all four problems in one cohesive production architecture—combining **non-custodial smart-vault custody**, **5-tier exploit-velocity analytics**, **convex marginal-yield water-filling**, **on-chain role/target firewalls**, **ENS-governed runtime policy**, and **net-profitable x402 unit economics**.

---

## 2. Sophisticated Multi-Layer Architecture

```text
+------------------------------------------------------------------------------------+
|                       Next.js 15 / React 19 Dashboard (web :3000)                  |
|   Overview (Yield & Charts) · All Vaults · Safety & Proofs · Live Demo Lab (A/B)   |
|   Minimalist Apple Frosted Glass Light/Dark UI · 1-Click Non-Custodial MetaMask    |
+-----------------------------------------+------------------------------------------+
                                          | REST / Wallet Prepare+Sign / A2A / MCP
+-----------------------------------------v------------------------------------------+
|               SentinelYield Autonomous Engine (agent :4020, Express/TS)            |
|                                                                                    |
|  [Layer 1] ENSv2 Boot Policy & A2A/MCP Identity  (agent/src/ensService.ts)         |
|    - Resolves sentinelyield.eth via UniversalResolverV2 on Sepolia                 |
|    - Syncs policy.max_tvl_drop_pct (50) & policy.window_sec (600) at startup       |
|    - Exposes /.well-known/agent.json, /api/a2a, and JSON-RPC 2.0 /api/mcp          |
|                                                                                    |
|  [Layer 2] Zero-Hardcode Registry Discovery      (agent/src/poolDiscovery.ts)      |
|    - Live reads Aave V3 AddressesProvider, Compound V3 Comet, GuardedYieldPool A/B |
|    - Reads Bonzo Finance ProtocolDataProvider on Hedera Testnet                    |
|                                                                                    |
|  [Layer 3] Convex Optimizer & 5-Tier Firewall    (yieldOptimizer.ts / anomaly.ts)  |
|    - 100-slice dilution-aware water-filling across healthy pools                   |
|    - SentinelAutopilotVaultV2 atomic deposit + 100% rescue strictly to `user`      |
|    - 25s continuous background watchdog evaluating 5 exploit/liquidity/oracle tiers  |
|                                                                                    |
|  [Layer 4] ParticleCS Bloxchain Execution Guard  (agent/src/bloxchainExecutor.ts)  |
|    - BasicAccount (0xbB3c...D1B11) separating owner / broadcaster / recovery        |
|    - EIP-712 MetaTransactionSigner + GuardController + RuntimeRBAC whitelist       |
|                                                                                    |
|  [Layer 5] Hedera Profitable Agent & DeFi Router (x402Hedera.ts / hedera / bonzo)  |
|    - HTTP 402 paywall via @x402/core + @x402/hedera (+0.25 HBAR/call)              |
|    - Real HBAR spend (-0.01 HBAR -> 0.0.98) + HCS audit logs (0.0.11750161)        |
|    - Live SaucerSwap V1 DEX swaps (HBAR <-> SAUCE) via 0.0.19264 on Hedera Testnet |
+------------------------------------------------------------------------------------+
```

---

## 3. How Decision-Making & Capital Preservation Work

### A. Live On-Chain Registry Discovery & ENSv2 Policy Sync
On boot (`syncPolicyFromEns()` in [`agent/src/server.ts`](agent/src/server.ts)), the agent resolves `sentinelyield.eth` on Ethereum Sepolia through `ENSV2_UNIVERSAL_RESOLVER_SEPOLIA` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) and binds `policy.max_tvl_drop_pct` (`50%`) and `policy.window_sec` (`600s`) directly into `PoolAnomalyDetector`—meaning protocol risk parameters can be updated via on-chain governance without rebuilding backend binaries.

Simultaneously, [`agent/src/poolDiscovery.ts`](agent/src/poolDiscovery.ts) discovers reserves dynamically from canonical protocol registries (`AaveV3Sepolia`, `CompoundV3Sepolia`, `BonzoHederaTestnet`, and `GuardedYieldPool` A/B) rather than relying on static JSON mocks.

### B. 5-Tier Exploit, Liquidity Crunch & Oracle Firewall
Implemented in [`agent/src/anomalyDetector.ts`](agent/src/anomalyDetector.ts) and executed every `25s` by [`agent/src/poolMonitor.ts`](agent/src/poolMonitor.ts), each pool snapshot is evaluated across sliding `2m / <=10 blocks`, `5m`, and `10m` windows:

| Guard / Tier | Trigger Condition | Enforcement Action | Capital Rescued |
| :--- | :--- | :--- | :---: |
| **`TIER_1_FAST_VELOCITY`** | `>= 15%` TVL or cash drop within `2m` or `<= 10 blocks` | Immediate autonomous emergency exit across all user vaults | **100%** |
| **`TIER_2_SUSTAINED_DRAIN`** | `>= 30%` TVL or cash drop over `10m` window | Autonomous exit + persistent pool blacklist | **100%** |
| **`TIER_3_HARD_CATASTROPHE`** | `>= 50%` TVL drop over `10m` window | Immediate full rescue + blacklist + `CRITICAL` HCS alert | **100%** |
| **`GUARD_4_LIQUIDITY_CRUNCH`** | Utilization `> 92%` **or** `> 35%` idle cash drop in `5m` | Blocks new inflows & executes immediate full rescue | **100%** |
| **`GUARD_5_ORACLE_DEVIATION`** | `> 5%` oracle vs reference price or share-price drift | Full exit + blacklist to prevent stale-oracle drainage | **100%** |
| **`RESERVE_FROZEN_OR_INACTIVE`** | `isFrozen === true` or `isActive === false` on-chain | Instant exit & allocation block | **100%** |

### C. Dilution-Aware Split Optimization & Non-Custodial `SentinelAutopilotVaultV2`
In [`agent/src/yieldOptimizer.ts`](agent/src/yieldOptimizer.ts), `optimizePortfolioSplit(...)` runs a 100-slice convex marginal-yield water-filling solver backed by `projectPostDepositApyBps(...)` (accounting for both share-based yield dilution and super-linear lending utilization curves `~U^1.35`).  
Capital is held inside [`contracts/contracts/SentinelAutopilotVaultV2.sol`](contracts/contracts/SentinelAutopilotVaultV2.sol), which guarantees:
- **Single-Confirmation User UX:** Deposit ETH or ERC-20 and deploy atomically across Pool A and Pool B in one MetaMask flow (`autopilot/prepare`).
- **Strict Non-Custodial Invariant:** The `guardian` agent role can deploy, rebalance between **whitelisted pools only**, or trigger an emergency exit—which **strictly sends rescued funds back to `user`**, never to an operator or third-party address. Depositors can self-withdraw at any time (`userWithdraw(...)`) with zero agent dependency.

---

## 4. Partner Prize Integrations, Feedback & Engineering Comments

### 4.1 Hedera — Most Profitable Agent & Smartest DeFi Agent

#### How We Used & Integrated Hedera Tools
- **`@x402/core` + `@x402/hedera` (Self-Hosted HTTP 402 Revenue Loop):**  
  Implemented in [`agent/src/x402Hedera.ts`](agent/src/x402Hedera.ts) and wired to `POST /api/x402/protect` and `POST /api/x402/auto-pay` in [`agent/src/server.ts`](agent/src/server.ts). Unauthenticated callers receive an HTTP `402 Payment Required` challenge (`x402Version: 2`, `ExactHederaScheme`, `hedera:testnet` CAIP-2, `0.25 HBAR` / `25000000 tinybar`). External counterparty `0.0.11750162` signs with `createClientHederaSigner` + `x402HTTPClient`, and the agent settles via `x402Facilitator` (`createHederaVerifyPayerSignature`, `createHederaPreflightTransfer`, `createHederaSignAndSubmitTransaction`).
- **Unit Economics & Net Profitability (`agent/src/hederaService.ts`):**  
  Every paid cycle produces verifiable positive cash flow directly on Hedera Testnet:
  - **Revenue (`+0.25 HBAR`):** Paid by counterparty client [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162) to agent treasury [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932).
  - **Direct On-Chain Input Spend (`-0.01 HBAR` + HCS fee):** Executes a real outbound `TransferTransaction` (`0.01 HBAR` -> `0.0.98`) for oracle/telemetry compute plus immutable audit commits (`X402_LIVE_POOL_ASSESSMENT`, `HEDERA_PNL_LEDGER`, `HEDERA_BONZO_DEFI_ACTION`) via `TopicMessageSubmitTransaction` on HCS Topic [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161).
  - **Net Operating Margin:** **+0.2399 HBAR per paid scan (~96% margin)**.
- **Smartest DeFi Agent — Live Hedera DeFi Execution (`agent/src/bonzoService.ts` & `agent/src/poolDiscovery.ts`):**  
  Inspects cross-chain Sepolia risk health (`SAFE` majority vs stress) and autonomously swaps `HBAR <-> SAUCE` (`0.0.1183558` / `0x...120f46`) on **SaucerSwap V1 Router (`0.0.19264`)** via Hashio EVM RPC (`https://testnet.hashio.io/api`), while also indexing live reserves from **Bonzo Finance** (`ProtocolDataProvider` `0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024`). When markets are healthy (`SAFE`), it enters yield/token exposure (`DEPOSIT` -> `swapExactETHForTokens`); under risk stress, it unwinds back into `HBAR` (`WITHDRAW` -> `swapExactTokensForETH`) and anchors reasoning to HCS.
- **Hedera Testnet Mirror Node Integration (`HederaAgentService.fetchLiveBalance`):**  
  Live HBAR balance & ledger states are pulled from `https://testnet.mirrornode.hedera.com/api/v1` and displayed in [`web/src/components/HederaLedgerPanel.tsx`](web/src/components/HederaLedgerPanel.tsx).

#### Live Verified Hedera HashScan Proofs
- **Agent Account:** [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932) | **Counterparty Payer:** [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162) | **HCS Topic:** [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161)
- **Live SaucerSwap Swap (`0.5 HBAR -> 27.506678 SAUCE`):** [`0x4bb98a...3f5dbb`](https://hashscan.io/testnet/transaction/0x4bb98a63e2b1aa7649f18e094501dac10b92cef0fcdfc7d4bc1348ed3d3f5dbb) + HCS Proof [`0.0.11073932@1796555009.632605080`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555009.632605080)
- **Live x402 Counterparty Revenue (`+0.25 HBAR`):** [`0.0.11073932@1796555010.968708211`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555010.968708211)
- **Live On-Chain Compute Spend (`-0.01 HBAR`):** [`0.0.11073932@1796555016.386925121`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.386925121)
- **Live HCS P&L Snapshot (`HEDERA_PNL_LEDGER`):** [`0.0.11073932@1796555016.568543241`](https://hashscan.io/testnet/transaction/0.0.11073932@1796555016.568543241)

#### Developer Feedback & Engineering Comments on Hedera
- **What Worked Exceptionally Well:** `@x402/hedera`'s `ExactHederaScheme` paired cleanly with `x402Facilitator` for sub-5-second testnet settlement, and HCS `TopicMessageSubmitTransaction` makes autonomous P&L + risk decisions publicly auditable for pennies (`~0.0001 HBAR`). Combining Mirror Node REST queries with Hashio JSON-RPC let one TypeScript agent bridge native Hedera and EVM DeFi contracts seamlessly.
- **Friction Points Encountered & Solved in Code:**
  1. **Hashio `eth_gasPrice` Flakiness (`bonzoService.ts`):** Testnet Hashio intermittently fails `eth_gasPrice` or fluctuates mid-broadcast. We had to implement `getSafeGasPrice()` (safe fallback to `2_200_000_000_000n`) plus an exponential retry wrapper `writeContractWithRetry()` for transient `"Failed to retrieve gas price"` and `429` responses.
  2. **Key Format Ergonomics Across `@hiero-ledger/sdk`, `@x402/hedera`, and `viem`:** Hedera tooling mixes DER-encoded ECDSA keys (`302e...`), raw 64-hex keys, and `0x`-prefixed EVM private keys, requiring custom key normalization helpers (`parseHederaKey` / `getEvmPrivateKey`) across all three services.
  3. **HTS Token Association Pre-Requisite Before EVM Swaps:** Swapping `HBAR -> SAUCE` via SaucerSwap's EVM router fails if the Hedera account hasn't first executed a native `TokenAssociateTransaction` for `WHBAR` (`0.0.15058`) and `SAUCE` (`0.0.1183558`), forcing hybrid `@hiero-ledger/sdk` + `viem` orchestration in `ensureTokensAssociated()`.
- **Suggestion for Hedera / Partner Teams:** Provide a unified `viem`-compatible key adapter inside `@x402/hedera` and auto-associate documentation/examples for HTS tokens when bridging Hedera native accounts with EVM DEX routers.

---

### 4.2 ENSv2 (`sentinelyield.eth`)

#### How We Used & Integrated ENSv2
- **End-to-End ENSv2 Sepolia Deployment & Custom Resolver (`contracts/contracts/SentinelEnsResolver.sol`, `contracts/scripts/setup-ensv2.mts`):**  
  Registered `sentinelyield.eth` via Sepolia `ETHRegistrar` (`0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3`) and deployed our minimal ENSIP-10 / ENSIP-5 / ENSIP-9 / EIP-137 compliant [`SentinelEnsResolver.sol`](contracts/contracts/SentinelEnsResolver.sol) (`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`), resolved live through canonical **ENSv2 `UniversalResolverV2`** (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`).
- **Dynamic Policy Binding + Machine-Readable Agent Discovery (`agent/src/ensService.ts`, `contracts/scripts/update-ensv2-records.mts`):**  
  Instead of using ENS solely as a human vanity address, SentinelYield treats `sentinelyield.eth` as its **authoritative control plane** resolved at startup and exposed on the UI (`web/src/app/api/ens/resolve/route.ts` & `EnsGuardrailPanel.tsx`):
  - **Governance Thresholds:** `policy.max_tvl_drop_pct` (`50`), `policy.window_sec` (`600`) dynamically configure `PoolAnomalyDetector` on boot.
  - **Protocol Discovery:** `agent.a2a` (`/.well-known/agent.json`), `agent.mcp` (`/api/mcp`), `agent.x402_endpoint` (`/api/x402/protect`).
  - **Multi-Chain Identity Verification:** `agent.registry`, `agent.payment_assets`, `agent.operated_accounts`, linking Sepolia Bloxchain `BasicAccount` (`0xbB3c...D1B11`), `Treasury` (`0xFAa4...605D`), and Hedera account (`0.0.11073932`) under one verifiable name.

#### Live Verified ENSv2 Sepolia Proofs
- **UniversalResolverV2:** `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`
- **SentinelEnsResolver:** [`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`](https://sepolia.etherscan.io/address/0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf)
- **Owner Address:** [`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`](https://sepolia.etherscan.io/address/0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400)
- **Live Text Record Transactions:**
  - `agent.a2a`: [`0x5d6452...100083`](https://sepolia.etherscan.io/tx/0x5d645269292ba3620cd156a97f34e85116974cee08456c24ed0bcbae00100083)
  - `agent.mcp`: [`0x0b716b...424fb`](https://sepolia.etherscan.io/tx/0x0b716be8d5833554c99aec1bed7503c6b04ede2352e4f6b1c5288ff6ba0424fb)
  - `agent.registry`: [`0x03ee05...692731`](https://sepolia.etherscan.io/tx/0x03ee05dfcc0a9c541fec0edec6fa86054d4ea71d0d5d628f4db820eaca692731)
  - `agent.payment_assets`: [`0x19cfc6...ff982`](https://sepolia.etherscan.io/tx/0x19cfc62ae7ee4ef85dcca64fa88353d495013e68854cc338dd03b541410ff982)
  - `agent.operated_accounts`: [`0xcce64b...ea1e7`](https://sepolia.etherscan.io/tx/0xcce64ba950312a1e98d0771d8029397b9635161e72d800ce350231fc1f7ea1e7)

#### Developer Feedback & Engineering Comments on ENSv2
- **What Worked Well:** `viem`'s `getEnsAddress` and `getEnsText` with explicit `universalResolverAddress: 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` paired cleanly with ENSIP-10 `resolve(bytes,bytes)` in `SentinelEnsResolver.sol`, allowing clean batched HTTP transport reads (`Promise.all` across 12 text records + address). Storing policy thresholds alongside A2A/MCP endpoints in ENS transforms naming into zero-redeploy agent governance.
- **Friction Points Encountered:**
  1. **Testnet Registration Complexity (`setup-ensv2.mts`):** Registering programmatically via ENSv2 `ETHRegistrar` on Sepolia required querying `getRegisterPrice` with Circle Sepolia USDC, swapping WETH -> USDC through Uniswap V3 Router02 if USDC was absent, executing `commit()`, waiting for commitment maturity, and calling `register()`—an unexpectedly steep setup curve for CLI scripts.
  2. **Lack of Canonical Agent Text-Record Key Standards:** Because emerging ecosystems use varied keys (`agent.a2a`, `agent.mcp`, `agent.x402_endpoint`, `policy.*`, `agent.operated_accounts`), clients currently need custom multi-key fan-out queries rather than a single ENSIP JSON manifest standard.
- **Comment / Suggestion:** Publishing a lightweight TypeScript `@ensdomains/agent-sdk` helper for ENSv2 registration + typed A2A/MCP text-record schemas would dramatically accelerate AI agent interoperability.

---

### 4.3 ParticleCS Bloxchain Protocol

#### How We Used & Integrated Bloxchain
- **Multi-Actor Governed `BasicAccount` (`contracts/scripts/setup-bloxchain.mts`):**  
  Deployed and configured a live **Bloxchain `BasicAccount`** (`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`) on Ethereum Sepolia using `@bloxchain/contracts` and `@bloxchain/sdk` (`BasicFactory`, `GuardController`, `RuntimeRBAC`, `MetaTransactionSigner`). Rather than trusting a single hot wallet, authority is split cleanly across three distinct actors: `owner` (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`), operational `broadcaster`, and `recovery`.
- **On-Chain Target & Function Whitelist Enforcement (`agent/src/bloxchainExecutor.ts`):**  
  Before executing, `BloxchainPoolExecutor.discoverGuardrailTargetsOnChain()` dynamically reads `guard.getFunctionWhitelistTargets(...)` from chain state—zero hardcoded target overrides. Authorized operations (`approve(address,uint256)` on whitelisted `MockUSDC`, `deposit(uint256)` / `withdraw(uint256)` / `emergencyWithdraw()` on `GuardedYieldPool` A/B) are packaged with `MetaTransactionSigner` (`SIGN_META_REQUEST_AND_APPROVE`, `metaTxDeadlineFor`) and broadcast on-chain. Any unauthorized selector or destination (such as a rogue `transfer(0x...dEaD, 1000)`) is deterministically blocked on-chain and decoded into human-readable form via `explainError(...)`.

#### Live Verified Bloxchain Proofs & Builder Feedback
- **Governed `BasicAccount`:** [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
- **Live `ALLOWED` Guarded Execution:** [`0x1aef06...82f55e`](https://sepolia.etherscan.io/tx/0x1aef0635853ac60db5d21432fa777ab482f312abd24a6fb93a6b24415c82f55e)
- **Live `REJECTED` Rogue Call Prevention:** Blocked unauthorized caller/target (`NoPermission: Caller 0x6FB09968970cA432D879448732fBEE2Da92766Dd does not have permission`)
- **Full Builder Feedback Document:** See root-level [`FEEDBACK.md`](FEEDBACK.md) *(referenced by the Bloxchain Builder Feedback submission)*.

#### Summary of Developer Feedback & Engineering Comments (`FEEDBACK.md`)
- **Strengths:** Role separation (`owner`/`broadcaster`/`recovery`), clean EIP-712 `MetaTransactionSigner` separation, and `explainError(...)` decode helpers eliminated hours of custom Solidity error debugging.
- **Concrete Friction Points & SDK Improvements Proposed in [`FEEDBACK.md`](FEEDBACK.md):**
  1. Export network factory addresses cleanly from `@bloxchain/sdk` instead of requiring filesystem reads from `node_modules/@bloxchain/contracts/official-deployed-addresses.json`.
  2. Offer a fluent 1-tx policy builder combining `GuardController` target/function registration (`encodeRegisterFunction` + `encodeAddTargetToWhitelist`) and `RuntimeRBAC` bitmap updates (`encodeAddFunctionToRole` + `createBitmapFromActions`).
  3. Clarify docs around single-step `SIGN_META_REQUEST_AND_APPROVE` vs multi-step `executeWithTimeLock` workflows, add a `.simulateGuardedCall(...)` dry-run helper, and allow configurable gas multipliers in `GuardController` helpers for 25s automated loops.

---

## 5. Hackathon Judging Criteria Alignment

| Judging Criterion | How SentinelYield Delivers Beyond a Hackathon Prototype | Code Evidence |
| :--- | :--- | :--- |
| **Originality** | Unifies **three distinct breakthroughs** typically built in isolation: (1) velocity-aware 5-tier exploit firewall + 100% rescue exit strictly to user, (2) convex dilution-aware multi-pool water-filling via atomic `SentinelAutopilotVaultV2`, and (3) an ENSv2-governed, Bloxchain-contained agent that pays its own compute bill via Hedera x402 (`~96%` net margin). | [`anomalyDetector.ts`](agent/src/anomalyDetector.ts), [`yieldOptimizer.ts`](agent/src/yieldOptimizer.ts), [`SentinelAutopilotVaultV2.sol`](contracts/contracts/SentinelAutopilotVaultV2.sol), [`x402Hedera.ts`](agent/src/x402Hedera.ts) |
| **Practicality** | Ready to test live today with zero mocked pool lists: real MetaMask Sepolia signing (`1-click` Autopilot deploy + self-withdraw), real Aave V3 / Compound V3 / Bonzo / GuardedYieldPool telemetry, live SaucerSwap Testnet swaps, and zero-config read-only inspection without wallet keys. | [`poolDiscovery.ts`](agent/src/poolDiscovery.ts), [`bonzoService.ts`](agent/src/bonzoService.ts), [`DemoLabPanel.tsx`](web/src/components/DemoLabPanel.tsx), [`render.yaml`](render.yaml) |
| **Usability (UI/UX/DX)** | **UI/UX:** Minimalist Apple frosted-glass light/dark interface (`AppleNav`, `AppleProductTour`, `TvlVelocityChart`) written in plain English for everyday DeFi users, with 1-click MetaMask Connect/Disconnect and an interactive 3-step Pool A/B Live Exploit Lab (including automatic Treasury pool reset). **DX:** OpenAPI-clear REST endpoints, standard A2A `agent.json`, JSON-RPC 2.0 MCP tools, typed `.env.example` templates, and honest SDK feedback in `FEEDBACK.md`. | [`AppleNav.tsx`](web/src/components/AppleNav.tsx), [`AppleProductTour.tsx`](web/src/components/AppleProductTour.tsx), [`EnsGuardrailPanel.tsx`](web/src/components/EnsGuardrailPanel.tsx), [`FEEDBACK.md`](FEEDBACK.md) |
| **WOW Factor** | Watch a real **Sepolia exploit drain execute on-chain**, watch the `25s` watchdog detect velocity bleed in real time, rescue **100%** of Vault capital straight back to the user's MetaMask wallet, log immutable proof to **Hedera HCS**, reject a rogue `0x...dEaD` transfer inside **Bloxchain**, rebalance **HBAR -> SAUCE** on SaucerSwap, and expose every pool metric natively to external agents via **ENSv2 -> A2A/MCP**. | [`poolMonitor.ts`](agent/src/poolMonitor.ts), [`bloxchainExecutor.ts`](agent/src/bloxchainExecutor.ts), [`HederaLedgerPanel.tsx`](web/src/components/HederaLedgerPanel.tsx) |

---

## 6. Deployed Contracts, Endpoints & Repository Map

### Live Deployments & Discovery Endpoints
- **Live Web Dashboard (Vercel):** [`https://sentinelyield-web.vercel.app`](https://sentinelyield-web.vercel.app)
- **Live Agent Backend (Render):** [`https://sentinelyield-agent.onrender.com`](https://sentinelyield-agent.onrender.com)
- **A2A Agent Card (`GET`):** [`https://sentinelyield-agent.onrender.com/.well-known/agent.json`](https://sentinelyield-agent.onrender.com/.well-known/agent.json) *(and `/api/a2a`)*
- **MCP Server (`POST` JSON-RPC 2.0):** `https://sentinelyield-agent.onrender.com/api/mcp` *(tools: `get_pool_health`, `get_ens_identity`, `get_hedera_pnl`, `get_bonzo_position`)*
- **x402 Risk Assessment Paywall (`POST`):** `https://sentinelyield-agent.onrender.com/api/x402/protect`

### Verified Ethereum Sepolia Smart Contracts
- `MockUSDC`: [`0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798`](https://sepolia.etherscan.io/address/0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798)
- `GuardedYieldPool A`: [`0x20F7DDB8A690593459fBB43B340ACdEc031309fE`](https://sepolia.etherscan.io/address/0x20F7DDB8A690593459fBB43B340ACdEc031309fE)
- `GuardedYieldPool B`: [`0x5De5A212c3198579cF45038DF1CF77348463117A`](https://sepolia.etherscan.io/address/0x5De5A212c3198579cF45038DF1CF77348463117A)
- `SentinelAutopilotVaultV2`: [`0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B`](https://sepolia.etherscan.io/address/0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B)
- `Treasury` (Demo Pool Liquidity Restorer): [`0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D`](https://sepolia.etherscan.io/address/0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D)
- `SentinelEnsResolver`: [`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`](https://sepolia.etherscan.io/address/0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf)
- `Bloxchain BasicAccount`: [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)

### Repository Structure
```text
.
├── contracts/                   # Hardhat + Solidity contracts, tests & Sepolia setup scripts
│   ├── contracts/               # SentinelAutopilotVaultV2, GuardedYieldPool, SentinelEnsResolver, MockUSDC
│   ├── scripts/                 # deploy-pools, deploy-autopilot-vault-v2, setup-bloxchain, setup-ensv2, update-ensv2-records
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
├── specs/                       # Spec-driven engineering artifacts (00-hackathon-compliance.md, 01-option-b-architecture.md)
├── FEEDBACK.md                  # ParticleCS Bloxchain Protocol builder feedback
├── AI_ATTRIBUTION.md            # Transparent human + AI development attribution
└── render.yaml                  # Multi-service Render deployment blueprint
```

---

## 7. Local Setup & Verification

Configure environment files from [`contracts/.env.example`](contracts/.env.example), [`agent/.env.example`](agent/.env.example), and [`web/.env.local.example`](web/.env.local.example), then run each package:

```bash
# 1. Smart contracts: compile & run Hardhat unit tests
cd contracts && npm install && npx hardhat test

# 2. Autonomous Agent: run detector/optimizer tests, type-check & start on :4020
cd ../agent && npm install && npm test && npm run build && npm start

# 3. Frontend Dashboard: build & start Next.js 15 app on :3000
cd ../web && npm install && npm run build && npm start
```

### Quick Live Endpoint Verification
```bash
# Agent health & capability status
curl -s http://localhost:4020/api/health

# Live ENSv2 identity & policy resolution
curl -s "http://localhost:4020/api/ens/resolve?name=sentinelyield.eth"

# Live A2A Agent Card & MCP Tool Discovery
curl -s http://localhost:4020/.well-known/agent.json
curl -s -X POST http://localhost:4020/api/mcp -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

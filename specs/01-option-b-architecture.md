# Specification 01: SentinelYield — Option B Technical Architecture

> **Goal:** An autonomous yield-optimizing and exploit-defense agent that stakes user funds across multiple pools for optimal risk-adjusted return, monitors pool liquidity in real time, and auto-withdraws if an abnormality (`>= 50%` TVL drop in `<= 10 minutes`, utilization spike, or oracle divergence) is detected — while operating under strict on-chain guardrails, verifiable ENSv2 identity, and Hedera `x402` revenue settlement.

---

## 1. System Architecture Across Option B Partners

```text
+-------------------------------------------------------------------+
|                   Next.js Live Web Dashboard (/web)               |
|  - Resolve agent via ENSv2 on Sepolia (no hard-coded addresses)   |
|  - View pool APYs, allocations, real-time TVL & anomaly alerts    |
|  - Deposit/Withdraw, Trigger Demo Exploit, & Test Guardrail Block |
|  - Live Agent P&L Ledger (x402 Revenue vs. Risk-Feed/LLM Costs)   |
+-----------------+------------------------+------------------------+
                  |                        |
                  v                        v
+---------------------------------+  +----------------------------------+
|    Ethereum Sepolia (11155111)  |  |        Hedera Testnet            |
|                                 |  |                                  |
| 1. ENSv2 Identity & Policy      |  | 1. x402 Risk-Oracle & Strategy   |
|    - UniversalResolverV2        |  |    Fee Endpoints (HBAR / HTS)    |
|    - ENSIP-25/26 text records:  |  |    - Agent pays per-call for     |
|      * x402 & MCP endpoints     |  |      anomaly telemetry (cost)    |
|      * max_tvl_drop_pct = 50    |  |    - Users/clients pay x402 fee  |
|      * window_sec = 600         |  |      for protection/yield (rev)  |
|                                 |  |                                  |
| 2. ParticleCS Bloxchain Account |  | 2. Hedera Yield / Lending Pools  |
|    - @bloxchain/contracts & sdk |  |    - Bonzo Finance Testnet data  |
|    - Official Sepolia factory   |  |      (hak-bonzo-plugin)          |
|    - On-chain rules:            |  |    - SaucerSwap / Hedera pools   |
|      * ALLOW: deposit/withdraw  |  |                                  |
|        on whitelisted Pool A/B  |  | 3. HCS Immutable Audit Trail     |
|      * REJECT: arbitrary send / |  |    - Logs every rebalance,       |
|        non-whitelisted contract |  |      anomaly score & rescue tx   |
|                                 |  |                                  |
| 3. Demo Lending Pools (A & B)   |  |                                  |
|    - Pool A (Stable APY)        |  |                                  |
|    - Pool B (Higher APY,        |  |                                  |
|      vulnerable to simulated    |  |                                  |
|      50%+ drain for live demo)  |  |                                  |
+---------------------------------+  +----------------------------------+
```

---

## 2. Core User & Agent Flows

### Flow 1: ENSv2 Agent Discovery & Policy Verification (Sepolia)
1. User enters an agent ENS name (e.g., `sentinel-alpha.<domain>.eth`) in the live web UI.
2. Frontend resolves it live via Sepolia `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) — **zero hard-coded addresses**.
3. UI reads ENSv2 text records (agent wallet, Bloxchain governed account address, Hedera account ID, `x402` endpoint URL, and risk rules `tvlDropThresholdPct=50`, `windowSeconds=600`).

### Flow 2: Governed Capital Allocation (ParticleCS Bloxchain on Sepolia)
1. Capital is held inside a **Bloxchain Governed Account** deployed via official `@bloxchain/sdk` / `@bloxchain/contracts` on Sepolia.
2. **Policy Rules Configured On-Chain:**
   - **ALLOWED:** Agent signer may call `deposit(amount)` and `withdraw(amount)` / `emergencyWithdraw()` ONLY on whitelisted Yield Pool contracts (`PoolA`, `PoolB`).
   - **REJECTED:** Agent signer CANNOT call `transfer()` to an external attacker address or interact with an unapproved contract — enforced directly on-chain by Bloxchain (`revert` / rejected execution proof for demo).
3. Agent evaluates APY vs. risk across pools and executes `deposit()` on `PoolA` and `PoolB` through the Bloxchain governed account.

### Flow 3: Real-Time Anomaly Detection & Emergency Rescue
1. Agent polls an **`x402`-protected Pool Telemetry & Risk Oracle** (hosted in `/agent`, settled on Hedera Testnet) + on-chain pool state (`totalAssets`, `availableLiquidity`, `utilizationRate`).
2. **Abnormality Rule (`50%` within `10 min`):**
   - Rolling 10-minute sliding window tracks `TVL_peak_10m` vs. `TVL_now`.
   - Trigger emergency exit if:
     - `(TVL_peak_10m - TVL_now) / TVL_peak_10m >= 0.50`, OR
     - Utilization jumps abruptly above `95%`, OR
     - Oracle/share-price diverges beyond safe bounds.
3. In the demo, triggering a simulated drain on `PoolB` drops its liquidity by `>=50%`. Within seconds, the agent:
   - Fires `emergencyWithdraw()` through the Bloxchain governed account (rescuing remaining available funds to safety),
   - Re-routes safe capital into `PoolA` (or holds safely in the governed vault),
   - Logs an immutable proof message to **Hedera Consensus Service (HCS)**.

### Flow 4: Hedera `x402` Monetization & Most Profitable Agent Ledger
- **Agent Expenses:** Pays small `x402` micro-payments on Hedera Testnet for each risk-oracle evaluation + tracks LLM/compute cost per cycle.
- **Agent Revenue:** Exposes an `x402`-protected endpoint (`/api/x402/protect` or `/api/x402/strategy-report`) where users/clients pay per protection cycle or strategy execution on Hedera Testnet (settled via Hedera x402 facilitator + verifiable on HashScan).
- **Live P&L Tracker:** Shows `Total Revenue (HBAR/USDC) - Total Costs (x402 data + inference) = Net Profit`, proving the agent is self-sustaining and profitable.

---

## 3. Build Phases (~24h Sprint Plan)
1. **Phase 1 — Smart Contracts & Bloxchain Guardrails (Sepolia):**
   - Deploy `MockUSDC`, `YieldPoolA` (steady yield), and `YieldPoolB` (higher yield + `simulateDrain()` for live demo) on Sepolia.
   - Provision Bloxchain Governed Account via `@bloxchain/sdk` on Sepolia with whitelist rules; verify **1 allowed tx** + **1 rejected tx** on Sepolia Etherscan.
2. **Phase 2 — ENSv2 Registration & Records (Sepolia):**
   - Register/configure ENSv2 name + agent subname on Sepolia with live ENSIP-25/26 records pointing to the deployed contracts & agent endpoint.
3. **Phase 3 — Hedera Agent + `x402` + HCS + Bonzo Integration:**
   - Build Node/TypeScript agent service: Hedera Testnet wallet, `x402` facilitator integration, HCS topic logging, Bonzo Finance testnet APY fetcher, 10-minute sliding-window anomaly detector, and live P&L tracker.
4. **Phase 4 — Live Web App & Deployment (Vercel):**
   - Build Next.js dashboard with live ENSv2 resolution, real-time pool monitor, Bloxchain allowed/rejected action tester, 1-click "Simulate Pool Drain" rescue flow, and HashScan + Sepolia Etherscan links.
5. **Phase 5 — Partner Forms, Docs & 2–4 Min Demo Video:**
   - Complete Bloxchain Builder Feedback Form, verify `README.md` + `AI_ATTRIBUTION.md`, record 1080p human-narrated 2–4 min demo video, and submit before `12:00 pm EST`.

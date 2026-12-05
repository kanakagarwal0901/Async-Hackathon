# SentinelYield — Autonomous Multi-Pool Yield & Exploit-Defense Agent

> **Event:** ETHGlobal Agentic Markets (Async Hackathon, Dec 3 – Dec 10, 2026)  
> **Track:** Classic ("From Scratch")  
> **Target Partner Prizes (Option B):** **Hedera** | **ENS (ENSv2)** | **ParticleCS (Bloxchain Protocol)**

## Overview

DeFi lending and liquidity pools continue to lose hundreds of millions of dollars from oracle glitches, cross-chain collateral contagion, precision bugs, and admin/multisig compromises. Depositors either manage positions manually or take bad-debt haircuts during multi-minute drains and bank runs.

**SentinelYield** is an autonomous AI yield-and-defense agent where a user deposits funds once and lets the agent:
1. **Allocate across multiple lending/yield pools** for optimal risk-adjusted APY.
2. **Monitor pool liquidity in real time** over a 10-minute sliding window.
3. **Automatically call `emergencyWithdraw()`** if pool TVL drops `>= 50%` within 10 minutes (or utilization spikes `>= 95%`), rescuing remaining available liquidity before it is drained.
4. **Enforce on-chain execution guardrails** via **ParticleCS Bloxchain Protocol** (`@bloxchain/contracts` & `@bloxchain/sdk` on Sepolia `11155111`) — allowing `deposit()`/`withdraw()`/`emergencyWithdraw()` only on whitelisted pools and rejecting unauthorized transfers on-chain.
5. **Resolve agent identity & risk policies live** via **ENSv2** (`UniversalResolverV2` `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` on Sepolia) with zero hard-coded addresses.
6. **Settle `x402` protection fees, track Agent P&L (`Most Profitable Agent`), read Bonzo Finance Testnet reserves, and log immutable HCS rescue proofs** on **Hedera Testnet** (`0.0.11073932`).

---

## Repository Structure

```text
Async Hackathon/
├── specs/                  # Spec-driven design, compliance checklists & architecture
├── contracts/              # Hardhat contracts (MockUSDC, GuardedYieldPool) + Bloxchain setup
├── agent/                  # Express/TypeScript agent, 10m anomaly engine, x402 & HCS service
├── web/                    # Next.js 15 live operational console & Sepolia/Hedera API routes
├── AI_ATTRIBUTION.md       # Transparent log of human direction vs. AI assistance
└── README.md               # Project overview, setup & explorer links
```

---

## Setup & Verification

### 1. Contracts (`/contracts`)
```bash
cd contracts
npm install
cp .env.example .env        # Add SEPOLIA_PRIVATE_KEY for 0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400
npx hardhat test            # Compiles Solidity & runs GuardedYieldPool unit tests
npx tsc --noEmit
```

Deploy pools & configure official ParticleCS Bloxchain Governed Account on Sepolia:
```bash
npm run deploy:sepolia      # Copy MOCK_USDC_ADDRESS, YIELD_POOL_A_ADDRESS, YIELD_POOL_B_ADDRESS to .env
npm run setup:bloxchain     # Mints BasicAccount via official BasicFactory, whitelists pools, runs 1 allowed + 1 rejected tx
```

### 2. Autonomous Agent (`/agent`)
```bash
cd agent
npm install
cp .env.example .env        # Add HEDERA_PRIVATE_KEY (for 0.0.11073932) & deployed Sepolia addresses
npm test                    # Runs PoolAnomalyDetector 50%-in-10m unit tests
npm run build               # TypeScript check
npm run dev                 # Starts API + x402 server on http://localhost:4020
```

### 3. Live Web Console (`/web`)
```bash
cd web
npm install
cp .env.local.example .env.local
npm run build
npm run dev                 # Opens http://localhost:3000
```

---

## Hackathon Compliance & Partner Links
- **Classic Track:** All specs, contracts, agent code, and UI were written from scratch after hackathon kickoff (`Dec 3, 2026`).
- **AI Transparency:** Full breakdown in [`AI_ATTRIBUTION.md`](./AI_ATTRIBUTION.md); planning artifacts in [`/specs`](./specs/).
- **Sepolia Deployer (`OWNER_ROLE`):** `0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`
- **Hedera Testnet Wallet:** `0.0.11073932`

## Live Sepolia Deployments & On-Chain Proofs (Chain ID `11155111`)
- **MockUSDC:** `0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798`
- **YieldPool A (Safe `6.80%` APY):** `0xdB8858C44bBdc2a0a14C94A03fd417889C570fB5`
- **YieldPool B (High-Yield `14.50%` APY):** `0xf80a4E31f8fc4819b7B1dAD84A9D5b6255836b95`
- **ParticleCS Bloxchain `BasicAccount`:** [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
  - Mint Tx: `0xd5272f3697fdbed41475d054045cd41e5e6f08a503e09532566d41c76ddb4d3a`
  - GuardController Whitelist Batches: `0xe571c9e06c8bf598b93292bfca0cb66d1ed0a058e682961dc86162e71c680118`, `0x1901e20dfa0d539ad737314537ddd072696639be93bf57fc076723da5ae77b19`, `0x4b550673f4c494b9d48eea7519dce2de0510945262ad35b313f7b909d3aefc84`
  - RuntimeRBAC Permission Batches: `0x433c894c16b8337d546f3db9f4adc44942d8c2c14fb85a2f488f062e0c800d87`, `0xe1a1727e08c9bf2a3e1a8597ccf10f180c0c66b1e2228215c2ca84014bcfdd11`
  - **[ALLOWED] Whitelisted `USDC.approve(PoolA)`:** [`0xcdb4ff7557e5aa3a32c11fd29c60f0135e29ee85494f84e04c077dbf285350dd`](https://sepolia.etherscan.io/tx/0xcdb4ff7557e5aa3a32c11fd29c60f0135e29ee85494f84e04c077dbf285350dd)
  - **[REJECTED] Rogue `transfer(0x...dEaD)`:** Blocked on-chain by Bloxchain (`NoPermission` / non-whitelisted selector)

# SentinelYield — Autonomous Multi-Protocol Yield & Exploit-Defense Agent

> **Event:** ETHGlobal Agentic Markets (Async Hackathon, Dec 3 – Dec 10, 2026)  
> **Track:** Classic ("From Scratch")  
> **Target Partner Prizes (Option B):** **Hedera** | **ENS (ENSv2)** | **ParticleCS (Bloxchain Protocol)**

## Overview

DeFi lending and liquidity pools suffer hundreds of millions in losses from utilization crunches, oracle glitches, liquidity bank runs, and rogue transactions. Instead of relying on fixed `.env` pool addresses or fake client-side simulations, **SentinelYield** discovers live lending pools directly from on-chain protocol registries in real time, filters out stressed pools showing utilization or TVL anomalies, stakes real testnet funds into the highest risk-adjusted healthy pool, and continuously monitors active staked positions to execute on-chain `withdraw()` exits if anomalies strike.

1. **Dynamic Multi-Protocol Pool Discovery (Zero Hardcoded `.env` Pools):** Queries protocol registries live at runtime:
   - **Aave V3 Sepolia** (`PoolAddressesProvider` `0x012bAC54348C0E635dCAc9D5FB99f06F24136C9A` -> resolves live `Pool` + `PoolDataProvider` and iterates all active reserves via `getAllReservesTokens()`).
   - **Compound V3 Sepolia** (`cUSDCv3` Comet `0xAec1F48e02Cfb822Be958B68C7957156EB3F0b6e`).
   - **Bonzo Finance Hedera Testnet** (`AaveProtocolDataProvider` `0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024`).
2. **Risk-Adjusted Optimal Pool Selection:** Evaluates every live reserve with `PoolAnomalyDetector`, automatically blocking high-APY stressed reserves (e.g., Compound V3 `cUSDCv3` at `101.2%` utilization or Aave `DAI`/`LINK`/`USDC` reserves exceeding `95%` utilization) and selecting the #1 healthy pool (e.g., `Aave V3 EURS`).
3. **Real On-Chain Staking & Continuous Staked Pool Monitor:** Executes `Pool.supply()` / `Pool.withdraw()` on Sepolia, runs a 25-second background monitor polling real on-chain liquidity and `aToken` balances, and automatically triggers on-chain withdrawal + Hedera HCS audit logging if TVL drops `>= 50%` within 10 minutes, utilization hits `>= 95%`, or a reserve freezes.
4. **ParticleCS Bloxchain Guardrails (`BasicAccount`):** Enforces on-chain RBAC and selector allowlists via `GuardController` & `MetaTransactionSigner` (`[ALLOWED]` vs `[REJECTED]` live proofs on Sepolia).
5. **ENSv2 Sepolia Identity & Policy Storage:** Registered `sentinelyield.eth` on Sepolia ENSv2 (`ETHRegistrar` `0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3`) with custom `SentinelEnsResolver` resolved dynamically via `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`).
6. **Hedera Testnet `x402` Settlement, P&L & HCS Audit Trail:** Serves HTTP `402 Payment Required` via `@x402/core` + `@x402/hedera` `ExactHederaScheme`, settles micro-fees on-chain between distinct payer (`0.0.11750162`) and treasury (`0.0.11073932`), tracks net profitability, and logs immutable audit events to HCS Topic `0.0.11750161`.

---

## Repository Structure

```text
Async Hackathon/
├── specs/                  # Spec-driven design, compliance checklists & architecture
├── contracts/              # Hardhat contracts (SentinelEnsResolver, GuardedYieldPool) + Bloxchain & ENSv2 setup scripts
├── agent/                  # Express/TypeScript agent: live poolDiscovery, realStaker, poolMonitor, x402 & HCS
├── web/                    # Next.js 15 live operational console & multi-protocol RPC API routes
├── AI_ATTRIBUTION.md       # Transparent log of human direction vs. AI assistance
└── README.md               # Project overview, setup & verified on-chain explorer links
```

---

## Setup & Verification

### 1. Contracts (`/contracts`)
```bash
cd contracts
npm install
npx hardhat test            # Compiles Solidity & runs GuardedYieldPool unit tests
npx tsc --noEmit
```

Setup scripts (optional if replicating deployments):
```bash
npm run setup:bloxchain     # Mints ParticleCS BasicAccount & verifies ALLOWED/REJECTED meta-txs
npm run setup:ensv2         # Deploys SentinelEnsResolver & registers ENSv2 name on Sepolia
```

### 2. Autonomous Agent (`/agent`)
```bash
cd agent
npm install
cp .env.example .env        # Add HEDERA_PRIVATE_KEY, HEDERA_CLIENT_* and SEPOLIA_PRIVATE_KEY (no pool addresses needed)
npm test                    # Runs PoolAnomalyDetector unit tests
npm run build               # TypeScript check
npm start                   # Starts discovery, continuous monitor, x402 & staking API on http://localhost:4020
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

## Verified On-Chain Proofs (All Settled Live — Zero Simulations)

### Ethereum Sepolia (`Chain ID 11155111`)
- **Agent / Owner Signer:** `0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`
- **ENSv2 Identity (`sentinelyield.eth`):**
  - `SentinelEnsResolver`: [`0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf`](https://sepolia.etherscan.io/address/0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf)
  - Commit Tx: [`0x53ec04bc29f621d1d056ea3edca584b9f54e520db3259f0a3fb7cfb48ba3fae1`](https://sepolia.etherscan.io/tx/0x53ec04bc29f621d1d056ea3edca584b9f54e520db3259f0a3fb7cfb48ba3fae1)
  - ENSv2 `ETHRegistrar.register()` Tx: [`0xf7c13b4c8e103e616138be5f25dfb9606f6c4f3f03f0676b3fe197699b79d8d3`](https://sepolia.etherscan.io/tx/0xf7c13b4c8e103e616138be5f25dfb9606f6c4f3f03f0676b3fe197699b79d8d3)
- **Live Aave V3 Sepolia Staking & Withdrawal (`Aave V3 EURS` chosen dynamically from 16 pools):**
  - `Pool.supply(250 EURS)`: [`0xedd658e4cb57fe373dbe0c1a9e749d119723a9f5b4999b813392cd866fe9fb52`](https://sepolia.etherscan.io/tx/0xedd658e4cb57fe373dbe0c1a9e749d119723a9f5b4999b813392cd866fe9fb52)
  - `Pool.withdraw(250 EURS)`: [`0x247a9729f6254ba0a7436febad14e24675205fdd67c42141299056c9fedbf929`](https://sepolia.etherscan.io/tx/0x247a9729f6254ba0a7436febad14e24675205fdd67c42141299056c9fedbf929)
  - Active Monitored Position `Pool.supply(500 EURS)`: [`0xd2141bc9e7e925c6a776b78a30953caca992d4230a21063a981c4d5d1b551280`](https://sepolia.etherscan.io/tx/0xd2141bc9e7e925c6a776b78a30953caca992d4230a21063a981c4d5d1b551280)
- **ParticleCS Bloxchain `BasicAccount`:** [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
  - Mint Tx: `0xd5272f3697fdbed41475d054045cd41e5e6f08a503e09532566d41c76ddb4d3a`
  - **[ALLOWED] GuardController MetaTx:** [`0xdb9d3924d5cc829514b75621e50fd7c2bf47e77057bad3f47867c73d08cdae34`](https://sepolia.etherscan.io/tx/0xdb9d3924d5cc829514b75621e50fd7c2bf47e77057bad3f47867c73d08cdae34)
  - **[REJECTED] Rogue `transfer(0x...dEaD)`:** Blocked on-chain by Bloxchain (`NoPermission`)

### Hedera Testnet (`Chain ID 296`)
- **Treasury / Agent Account:** [`0.0.11073932`](https://hashscan.io/testnet/account/0.0.11073932)
- **x402 Counterparty Payer Account:** [`0.0.11750162`](https://hashscan.io/testnet/account/0.0.11750162)
- **HCS Audit Topic:** [`0.0.11750161`](https://hashscan.io/testnet/topic/0.0.11750161)
- **Live `@x402/hedera` `ExactHederaScheme` Settlements:**
  - [`0.0.11073932@1796496709.045131676`](https://hashscan.io/testnet/transaction/0.0.11073932@1796496709.045131676)
  - [`0.0.11073932@1796497498.210154305`](https://hashscan.io/testnet/transaction/0.0.11073932@1796497498.210154305)
- **HCS Staking & Withdrawal Proofs:**
  - Stake Audit: [`0.0.11073932@1796497392.088452260`](https://hashscan.io/testnet/transaction/0.0.11073932@1796497392.088452260)
  - Withdraw Audit: [`0.0.11073932@1796497412.210987605`](https://hashscan.io/testnet/transaction/0.0.11073932@1796497412.210987605)

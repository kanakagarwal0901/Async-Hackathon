# AI Tool Attribution & Transparency Log

Per **ETHGlobal Agentic Markets** rules on **Use of AI Tools**:
- **Human Direction & Ownership:** Project ideation, partner selection (Option B: Hedera, ENS, ParticleCS), architectural decisions, risk-threshold policy (`>=50%` TVL drop within 10 minutes), testnet wallet provisioning (`0.0.11073932`, `0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`), live deployments, and human-voiced demo narration are directed and owned by the team.
- **AI Assistance:** Used as an engineering copilot for drafting spec documents, scaffolding Solidity/Hardhat contracts, integrating `@bloxchain/sdk`, `@hiero-ledger/sdk`, `@x402/hedera`, and `viem`, writing unit tests, and building the Next.js operational console. All generated code is reviewed, compiled, and verified by the developer.
- **Spec-Driven Artifacts:** All planning and compliance documents are preserved in [`./specs/`](./specs/).

---

## File-by-File Attribution Log

| File / Directory | Role | Authorship / AI Involvement | Notes |
| :--- | :--- | :--- | :--- |
| `.gitignore`, `README.md` | Repo setup & documentation | Human-directed, AI-drafted | Reviewed & aligned with Classic Track rules |
| `AI_ATTRIBUTION.md` | AI usage transparency log | Human-directed, AI-drafted | Updated incrementally with each module |
| `specs/00-hackathon-compliance.md` | ETHGlobal rules & partner gates | Human-directed, AI-researched | Verified against official ETHGlobal guidelines |
| `specs/01-option-b-architecture.md` | Option B technical specification | Human-designed idea, AI-structured | Architecture for Hedera + ENSv2 + ParticleCS |
| `contracts/contracts/MockUSDC.sol` | Testnet 6-decimal stablecoin | Human-directed, AI-scaffolded | OpenZeppelin `ERC20` + testnet faucet |
| `contracts/contracts/GuardedYieldPool.sol` | Share-based yield & emergency rescue pool | Human-directed, AI-scaffolded | Includes `emergencyWithdraw()` & demo drain hook |
| `contracts/scripts/deploy-pools.ts` | Sepolia pool deployment script | Human-directed, AI-scaffolded | Deploys `MockUSDC`, `PoolA`, `PoolB` |
| `contracts/scripts/setup-bloxchain.mts` | ParticleCS Bloxchain setup & verification | Human-directed, AI-scaffolded | Uses official `@bloxchain/contracts` + `@bloxchain/sdk` |
| `contracts/contracts/SentinelEnsResolver.sol` | ENSv2 ENSIP-10/EIP-137 policy resolver | Human-directed, AI-scaffolded | Stores live policy & multi-chain identity records |
| `contracts/scripts/setup-ensv2.mts` | Sepolia ENSv2 registration & record binding | Human-directed, AI-scaffolded | Commit-reveal registration on ENSv2 `ETHRegistrar` |
| `contracts/test/GuardedYieldPool.test.ts` | Hardhat pool & rescue tests | Human-directed, AI-drafted | Verified via `npx hardhat test` |
| `agent/scripts/setup-hedera.ts` | Hedera HCS topic & counterparty setup | Human-directed, AI-scaffolded | Provisions live HCS topic & `x402` client account |
| `agent/src/anomalyDetector.ts` | 10-min sliding-window anomaly engine | Human-designed policy, AI-implemented | Enforces `>=50%` TVL drop, `>=95%` util & freeze guards |
| `agent/src/poolDiscovery.ts` | Multi-protocol on-chain pool discovery | Human-directed, AI-scaffolded | Zero fixed `.env` pools; queries Aave V3, Compound V3, Bonzo |
| `agent/src/realStaker.ts` | Real on-chain Aave V3 supply & withdraw | Human-directed, AI-scaffolded | Broadcasts `Pool.supply()` & `Pool.withdraw()` on Sepolia |
| `agent/src/poolMonitor.ts` | Continuous live pool anomaly monitor | Human-directed, AI-scaffolded | Polls RPCs every 25s & auto-exits staked anomalies |
| `agent/src/ensService.ts` | Sepolia ENSv2 live resolver | Human-directed, AI-scaffolded | Queries `UniversalResolverV2` (`0xeEeE...EeEe`) |
| `agent/src/hederaService.ts` | Hedera Testnet HCS & x402 P&L ledger | Human-directed, AI-scaffolded | Uses `@hiero-ledger/sdk` & Mirror Node |
| `agent/src/bonzoService.ts` | Live Bonzo Finance Testnet market reader | Human-directed, AI-scaffolded | Queries `0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024` |
| `agent/src/bloxchainExecutor.ts` | Live Sepolia Bloxchain guardrail executor | Human-directed, AI-scaffolded | Uses `@bloxchain/sdk` `GuardController` + `MetaTransactionSigner` |
| `agent/src/x402Hedera.ts` | Live Hedera x402 server/facilitator/client engine | Human-directed, AI-scaffolded | Uses `@x402/core` + `@x402/hedera` `ExactHederaScheme` |
| `agent/src/server.ts` | Express API + HTTP 402 + auto-monitor server | Human-directed, AI-scaffolded | Exposes `/api/pools/discover`, `/api/stake/*`, `/api/monitor/*`, `/api/x402/*` |
| `agent/test/anomalyDetector.test.ts` | Node unit tests for anomaly detector | Human-directed, AI-drafted | Verified via `npm test` |
| `web/src/app/**`, `web/tailwind.config.ts` | Next.js live dashboard & multi-protocol API routes | Human-directed, AI-scaffolded | Zero fixed `.env` pools; live Aave V3, Compound V3 & Bonzo discovery, staking & monitoring |
| `web/src/components/**`, `web/src/types/sentinel.ts` | Modular frontend UI components & TypeScript types | Human-directed, AI-scaffolded | Preserved Apple-style UI tokens & telemetry components |

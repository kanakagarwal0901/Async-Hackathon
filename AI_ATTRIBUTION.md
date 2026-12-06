# AI Tool Attribution, Human Involvement & Spec-Driven Log

This document provides a complete, transparent record of how AI tools assisted team development on **SentinelYield** for **ETHGlobal Agentic Markets** (Classic "From Scratch" Track, Option B: Hedera, ENS, and ParticleCS Bloxchain), in strict accordance with the hackathon's **Attribution**, **Involvement**, and **Spec-Driven Development** rules.

---

## 1. Hackathon Compliance Overview

### A. Attribution
AI coding and writing assistants (interactive IDE/CLI pair-programming assistants) were used strictly as engineering copilots during development. Every file, module, smart contract, test suite, and UI component created or assisted with AI is itemized explicitly in the **File-by-File Attribution Log** in Section 4 below, along with human vs. AI responsibilities. Zero third-party proprietary codebases were used; only public SDKs/libraries (`@bloxchain/contracts`, `@bloxchain/sdk`, `@hiero-ledger/sdk`, `@x402/core`, `@x402/hedera`, `@openzeppelin/contracts`, `viem`, `express`, `next`, `tailwindcss`, `lucide-react`) are imported.

### B. Meaningful Human Involvement & Ownership
AI tools assisted implementation velocity, never replacing human architectural judgment, financial risk design, verification, or live deployment ownership. Core contributions driven directly by the team include:
- **Ideation & Track Architecture:** Selecting Option B (**Hedera** + **ENSv2** + **ParticleCS Bloxchain**) and designing SentinelYield's core thesis—combining multi-pool yield splitting (`yieldOptimizer` + `SentinelAutopilotVault` / `VaultV2`) with deterministic sliding-window exploit exit protection.
- **Risk Policy & Economic Calibration:** Defining the 5-tier exploit-defense rules (`>=15%` 2m rapid velocity drop, `>=30%` sustained drain, `>=50%` catastrophe drop within 10 minutes, `>92%` utilization / `>35%` 5m cash-crunch block, and `>5%` Chainlink vs. vault oracle divergence — enforcing 100% rescue exits across triggered guards) and ensuring positive net P&L on Hedera `x402` settlements (`0.25 HBAR` revenue vs. operational data cost).
- **On-Chain Provisioning & Verification:** Generating and funding Sepolia & Hedera Testnet accounts (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`, Hedera `0.0.11073932`, `0.0.11750162`, HCS Topic `0.0.11750161`), configuring Bloxchain `BasicAccount` (`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`) allowed vs. rejected on-chain transactions, registering `sentinelyield.eth` on Sepolia ENSv2, deploying vault/pool contracts, running MetaMask signing tests, and verifying transaction hashes on Sepolia Etherscan and HashScan.
- **Product, UX & Iterative Polish:** Directing every UI iteration—from simplifying complex DeFi terminology into beginner-friendly plain English, to enforcing an Apple-inspired frosted glass light/dark design system with minimal semantic green/red status accents, multi-pool split visibility, interactive Pool A/B crash simulation (`DemoLabPanel`), navbar balance cleanup, and MetaMask disconnect handling.
- **Testing & Code Auditing:** Reviewing all diffs, running TypeScript (`tsc --noEmit`), Next.js production builds (`npm run build`), Hardhat tests (`npx hardhat test`), Node agent unit tests, headless browser light/dark UI checks, and recording human-voiced demo videos.

### C. Spec-Driven Development & Planning Artifacts
All specification files, compliance checklists, and architectural blueprints directing our workflow are committed in [`./specs/`](./specs/):
- [`specs/00-hackathon-compliance.md`](./specs/00-hackathon-compliance.md) — Official Classic Track, Hedera (`x402`, P&L, HCS), ENSv2 (`UniversalResolverV2`), ParticleCS Bloxchain (`ALLOWED` vs. `REJECTED` proof gates), and demo video rules checklist.
- [`specs/01-option-b-architecture.md`](./specs/01-option-b-architecture.md) — End-to-end multi-chain architecture diagram, ENSv2 policy resolution flow, Bloxchain guardrail execution model, 10-minute TVL drop detector specification, Hedera `x402` P&L ledger design, and phased build plan.

To give judges full visibility into how the team directed AI tools across the build lifecycle (beyond the final generated code), Section 2 records the sequential prompts and human engineering directions used alongside [`./specs/`](./specs/).

---

## 2. Spec-Driven Prompts & Direction History

1. **Compliance & Architecture Spec Phase (`specs/00-*`, `specs/01-*`):**
   - *Human Direction:* Established Option B partner hard gates, zero-hardcode policy (read targets dynamically via ENSv2 and on-chain registries), and phased smart contract + agent + Next.js plan before writing application code.
2. **Core Smart Contracts & Protocol Scaffolding (`contracts/`):**
   - *Human Prompt / Direction:* Implement `MockUSDC.sol`, `GuardedYieldPool.sol` (including `emergencyWithdraw()` and owner/treasury drain simulation hooks for live demos), and `SentinelEnsResolver.sol` compatible with Sepolia `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`), plus Hardhat setup scripts (`setup-bloxchain.mts`, `setup-ensv2.mts`) and `GuardedYieldPool.test.ts`.
3. **Zero-Hardcode Live Discovery, 5-Tier Anomaly Engine & Real Hedera x402 (`8d94f7b`, `e4fc1a8`):**
   - *Human Prompt / Direction:* Eliminate all hardcoded `.env` pool fallbacks and client-side simulated `x402` bypasses. Query Aave V3, Compound V3, and Bonzo Finance live at runtime, calibrate the 5-tier sliding-window `PoolAnomalyDetector`, hydrate historical HCS messages cleanly, and settle real `@x402/hedera` `ExactHederaScheme` micro-payments between payer and treasury.
4. **One-Signature Autopilot Vaults & Multi-Pool Optimizer (`261a464` .. `ceaaedb`):**
   - *Human Prompt / Direction:* Deploy `SentinelAutopilotVault.sol` and `SentinelAutopilotVaultV2.sol` on Sepolia with ERC-4626 / `GuardedYieldPool` integrations (`yieldOptimizer.ts`, `autopilotService.ts`) so users confirm once in MetaMask while the agent dynamically splits funds across safe pools and executes delegated emergency exits across Pool A / Pool B during crash demos.
5. **Beginner-Friendly UX, Minimalist Apple Frosted Glass Light/Dark UI & Live Controls (`db5b7da` .. `da41857`):**
   - *Human Prompts / Direction (chronological):*
     - *"Simplify the frontend so someone with no crypto knowledge can use it, use plain everyday language, and align all frontend panels with backend features without changing any backend code."*
     - *"Switch to a minimalist Apple-inspired black-and-white light and dark mode theme with frosted glass aesthetics, grey neutral tones, smooth transitions/animations, and keep green and red strictly minimal for success/safe and abort/danger states."*
     - *"Add a Disconnect Wallet button on the navbar with clean state reset, remove ETH and HBAR values from the top navbar, and integrate the streamlined Live Demo crash simulator."*

---

## 3. Verification Workflow & Non-AI Assets
- **Manual & Automated Checks Run by Team:**
  - `contracts/`: `npx hardhat test` & `npx tsc --noEmit`
  - `agent/`: `npm test` (unit tests in `anomalyDetector.test.ts`, `yieldOptimizer.test.ts`) & `npm run build`
  - `web/`: `npx tsc --noEmit`, `npm run build`, automated accessibility/contrast/responsive checks, and live headless browser verification across Light and Dark themes (`http://localhost:3000`).
- **Human-Authored Non-Code Assets:**
  - Live Sepolia & Hedera testnet deployments, MetaMask testing, partner feedback submissions, and human-voiced demo walkthrough video.

---

## 4. Complete File-by-File Attribution Log

### Specs & Documentation
| File | Role | Human Contribution | AI Assistance |
| :--- | :--- | :--- | :--- |
| `specs/00-hackathon-compliance.md` | Track rules & partner gates | Defined hackathon deadline, Classic Track constraints & verification checklist | Formatted structured markdown checklist against prompt requirements |
| `specs/01-option-b-architecture.md` | System specification | Designed multi-chain architecture, 50%/10m rescue rule & x402 flow | Drafted ASCII diagrams, sequence descriptions & phased sprint plan |
| `README.md` | Setup guide & proof links | Verified live explorer hashes, Hedera/Sepolia IDs & run instructions | Structured setup commands, badges & architecture summary |
| `AI_ATTRIBUTION.md` | AI transparency disclosure | Directed prompt log, rules audit & human involvement record | Compiled file-by-file inventory & formatting |

### Smart Contracts, Deployment Scripts & Hardhat Tests (`/contracts`)
| File | Role | Human Contribution | AI Assistance |
| :--- | :--- | :--- | :--- |
| `contracts/hardhat.config.ts`, `package.json`, `tsconfig.json`, `.env.example` | Build & network config | Configured Sepolia network targets & environment schema | Scaffolded standard Hardhat TypeScript configuration |
| `contracts/contracts/MockUSDC.sol` | 6-decimal ERC-20 testnet asset | Defined minting & Treasury/faucet behavior for Sepolia testing | Scaffolded OpenZeppelin ERC-20 implementation |
| `contracts/contracts/GuardedYieldPool.sol` | Share-based guarded lending pool | Designed share math, `emergencyWithdraw()`, delegated rescue & crash drain rules | Assisted Solidity syntax & NatSpec comments |
| `contracts/contracts/SentinelAutopilotVault.sol` | Single-signature multi-pool vault V1 | Architected non-custodial vault deposit/rebalance/rescue permissions | Generated contract boilerplate & SafeERC20 wiring |
| `contracts/contracts/SentinelAutopilotVaultV2.sol` | Multi-pool split vault V2 | Designed multi-pool allocation splits & ERC-20/Pool withdrawals | Assisted Solidity vault state machine & error types |
| `contracts/contracts/SentinelEnsResolver.sol` | Sepolia ENSv2 text/address resolver | Specified ENSIP policy record keys & resolver authorization | Drafted EIP-137 / ENSIP-10 resolver interface methods |
| `contracts/contracts/test/MockAutopilotTargets.sol` | Test mock pools for Hardhat | Defined unit test edge cases | Scaffolded mock ERC-20/Aave target stubs |
| `contracts/scripts/deploy-pools.ts`, `deploy-upgraded-pools.ts`, `deploy-autopilot-vault.ts`, `deploy-autopilot-vault-v2.ts` | Live Sepolia deployment scripts | Executed live deployments & recorded verified addresses | Generated idempotent deployment/verification TypeScript scripts |
| `contracts/scripts/setup-bloxchain.mts` | Bloxchain RBAC setup & proof | Configured whitelisted selectors, verified ALLOWED vs. REJECTED proofs | Integrated `@bloxchain/contracts` + `@bloxchain/sdk` calls |
| `contracts/scripts/setup-ensv2.mts` | Sepolia ENSv2 registration | Funded `.eth` commit-reveal & verified `UniversalResolverV2` lookup | Assisted commit-reveal registration script |
| `contracts/test/GuardedYieldPool.test.ts`, `SentinelAutopilotVault.test.ts`, `SentinelAutopilotVaultV2.test.ts` | Contract unit tests | Specified rescue/withdrawal test scenarios & edge assertions | Drafted Hardhat/Chai unit test cases |

### Autonomous Agent Backend (`/agent`)
| File | Role | Human Contribution | AI Assistance |
| :--- | :--- | :--- | :--- |
| `agent/package.json`, `tsconfig.json`, `.env.example` | Agent runtime configuration | Set ports, SDK dependencies & zero-pool-hardcode policy | Scaffolded TypeScript Node project config |
| `agent/scripts/setup-hedera.ts` | Hedera HCS topic & account provisioning | Provisioned live Hedera Testnet IDs & counterparty accounts | Integrated `@hiero-ledger/sdk` account/topic setup |
| `agent/src/anomalyDetector.ts` | 5-tier sliding-window risk engine | Designed Tiers 1–3 TVL drops, Guard 4 crunch & Guard 5 oracle bounds | Implemented sliding-window TypeScript logic & scoring |
| `agent/src/yieldOptimizer.ts` | Multi-pool split optimizer | Designed risk-adjusted split allocation & cap logic | Assisted optimization algorithm & sorting helpers |
| `agent/src/poolDiscovery.ts` | Live Aave/Compound/Bonzo/GuardedPool scanner | Directed dynamic on-chain discovery & zero-hardcode policy | Drafted `viem` multicall/ABIs for protocol registries |
| `agent/src/realStaker.ts` | On-chain supply, withdraw & delegated rescue | Verified MetaMask EIP-1193 prep & rescue paths on Sepolia | Assisted calldata encoding & gas/allowance handling |
| `agent/src/autopilotService.ts` | Autopilot orchestration & Treasury faucet | Directed 1-signature flow, rebalancing & Pool A/B crash demo endpoints | Implemented Express service methods & state transitions |
| `agent/src/poolMonitor.ts` | 25s background exploit monitor | Tuned polling cadence, cooldown blacklisting & auto-exit triggers | Drafted interval loop & HCS critical alert dispatch |
| `agent/src/ensService.ts` | Live ENSv2 text-record reader | Specified runtime policy sync from `UniversalResolverV2` | Implemented batched ENSIP resolution helpers |
| `agent/src/hederaService.ts` | HCS audit logger & P&L ledger | Designed P&L accounting & Mirror Node hydration rules | Integrated `@hiero-ledger/sdk` & Mirror Node API client |
| `agent/src/bloxchainExecutor.ts` | Bloxchain live guardrail runner | Defined ALLOWED/REJECTED proof demos on Sepolia | Integrated on-chain `GuardController` target inspection |
| `agent/src/x402Hedera.ts` | Hedera `x402` server & auto-payer | Calibrated `0.25 HBAR` safety check fee & live settlement rule | Integrated `@x402/core` & `@x402/hedera` `ExactHederaScheme` |
| `agent/src/server.ts` | Express API & HTTP 402 routes | Designed REST surface (`/api/health`, `/api/pools/*`, `/api/autopilot/*`, `/api/x402/*`) | Scaffolded Express route handlers & error responses |
| `agent/test/anomalyDetector.test.ts`, `yieldOptimizer.test.ts` | Agent unit tests | Specified 5-tier threshold & split regression cases | Drafted `node:test` assertions |

### Next.js Frontend & Read APIs (`/web`)
| File | Role | Human Contribution | AI Assistance |
| :--- | :--- | :--- | :--- |
| `web/src/app/api/ens/resolve/route.ts`, `web/src/app/api/network/live/route.ts` | Next.js read-only Sepolia/Hedera RPC routes | Enforced zero private keys & zero hardcoded pools | Implemented server-side `viem` & Mirror Node readers |
| `web/src/types/sentinel.ts` | Shared frontend TypeScript models | Defined UI-facing policy, guard labels & pool types | Synced TypeScript interfaces with backend responses |
| `web/src/app/globals.css`, `web/src/app/layout.tsx` | Apple frosted glass Light/Dark theme & pre-paint switcher | Directed black/white/grey palette, minimal semantic green/red, frosted glass surfaces & smooth animation feel | Authored CSS custom properties, `@keyframes`, `prefers-reduced-motion` rules & theme script |
| `web/src/components/AppleNav.tsx` | Minimalist frosted navbar & wallet controls | Requested minimal tabs, Light/Dark switch, Disconnect button & removal of navbar ETH/HBAR clutter | Implemented responsive desktop/mobile navigation & controls |
| `web/src/app/page.tsx` | Main operational dashboard | Directed beginner-friendly copy, 1-signature Autopilot UX, multi-pool split cards, disconnect state reset & zero backend edits | Built React state hooks, MetaMask EIP-1193 flows & responsive sections |
| `web/src/components/TvlVelocityChart.tsx` | Featured live vaults preview | Specified plain-English safety tags & utilization bars | Built component markup & sort order |
| `web/src/components/AppleProductTour.tsx` | Interactive "What If" crash simulator | Directed plain explanation of live protection rules | Built interactive slider & savings comparison cards |
| `web/src/components/EnsGuardrailPanel.tsx` | 5-tier policy, Bloxchain lock & ENSv2 verifier | Specified judge-verifiable guardrail test & ENSv2 lookup UX | Built status cards, event feed & resolver form |
| `web/src/components/HederaLedgerPanel.tsx` | Hedera `x402` P&L & HCS receipts panel | Specified P&L filters & HashScan topic link | Built filterable ledger & profit bar |
| `web/src/components/DemoLabPanel.tsx` | 3-step Pool A/B crash simulator | Directed simplified live crash demo flow for judges | Built step-by-step interactive demo controller |

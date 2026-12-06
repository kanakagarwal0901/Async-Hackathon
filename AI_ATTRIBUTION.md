# AI Attribution, Human Involvement & Spec-Driven Workflow Log

**Project:** SentinelYield — Autonomous Cross-Protocol Yield & Exploit-Defense Agent  
**Event:** ETHGlobal Agentic Markets (Classic "From Scratch" Track, Option B: Hedera, ENS, ParticleCS Bloxchain)

We built SentinelYield using a hybrid human + AI workflow. AI tools helped us draft code, tests, docs, and UI components much faster, while our team drove the product design, architecture, risk parameters, debugging, live testnet deployments, and final verification. This document explains clearly where and how AI was used so judges have the full picture.

---

## 1. AI Tools Used & How They Helped (Attribution)

During development, our team used AI coding assistants (ChatGPT, Claude / Claude Code, and IDE/CLI coding agents) as pair-programming copilots. Specifically, AI tools were used to:
- **Draft planning & documentation layouts:** Turn our compliance requirements and system architecture notes into structured Markdown in `specs/`, `README.md`, and this file.
- **Generate contract, script & SDK code:** Generate Solidity contract starters (`GuardedYieldPool.sol`, `SentinelAutopilotVault.sol`, `SentinelAutopilotVaultV2.sol`, `SentinelEnsResolver.sol`), Hardhat scripts, and TypeScript integration helpers for `@bloxchain/sdk`, `@hiero-ledger/sdk`, `@x402/core`, `@x402/hedera`, and `viem`.
- **Implement backend & frontend modules from specs:** Write TypeScript agent services, sliding-window calculations, Express API handlers, Next.js read routes, React components, Tailwind/CSS frosted glass styling, and unit test suites (`contracts/test/*` and `agent/test/*`).
- **Refactor & polish UI changes:** Restructure React components and CSS variables according to our UX feedback without breaking backend APIs.

**Non-Code Assets:**
- The architecture diagram in `specs/01-option-b-architecture.md` and CSS glass theme tokens in `web/src/app/globals.css` were drafted with AI assistance under team direction.
- Live testnet transactions, explorer verification links, MetaMask testing screenshots, and our human-voiced demo video were produced directly by our team (with no AI voiceover/TTS).

**External Dependencies:** Zero pre-existing proprietary code was imported. All packages (`@openzeppelin/contracts`, `@bloxchain/contracts`, `@bloxchain/sdk`, `@hiero-ledger/sdk`, `@x402/hedera`, `viem`, `next`, `tailwindcss`, `lucide-react`) are standard public npm packages listed in `package.json`.

---

## 2. Meaningful Team Contributions (Human Involvement)

AI did not run the project autonomously on its own. Our team made the core technical decisions, caught real-world bugs during testnet execution, and directed every iteration:
1. **Problem Statement & Partner Architecture:** Decided to focus Option B around real multi-protocol liquidity protection rather than a single mock pool, combining dynamic discovery (Aave V3, Compound V3, Bonzo Finance, SaucerSwap, GuardedYieldPools) with ENSv2 identity, Bloxchain RBAC guardrails, and Hedera x402 monetization.
2. **Risk Threshold & P&L Engineering:** Chose and tuned all 5 exploit-defense rules (`>=15%` 2-minute fast drop, `>=30%` sustained drain, `>=50%` 10-minute catastrophe threshold, `>92%` utilization / `>35%` 5-minute cash crunch, and `>5%` Chainlink price deviation) and calibrated the `0.25 HBAR` x402 fee so the agent remains net profitable.
3. **Live Testnet Setup & Debugging:** Provisioned funded Sepolia and Hedera Testnet accounts (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`, Hedera `0.0.11073932`, `0.0.11750162`, HCS Topic `0.0.11750161`), registered `sentinelyield.eth` on Sepolia ENSv2 with A2A/MCP text records, deployed all pools and vaults, configured the Bloxchain `BasicAccount` (`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`) allowed/rejected permissions, and documented real SDK friction in `FEEDBACK.md`.
4. **Iterative Fixes Found Through Real Testing:**
   - Removed early hardcoded `.env` pool fallbacks and simulated `x402` bypasses after testing failed/offline paths.
   - Changed Fast Velocity rescue behavior from partial 50% exits to full 100% rescue exits across triggered guards after observing Pool A/B crash tests (`a1c75f3`).
   - Isolated MetaMask user balances from the agent treasury signer (`0d7f1f5`) and added real `GuardedYieldPool` + `VaultV2` withdrawal flows.
5. **UX Direction & Verification:** Requested a simpler interface for non-crypto users, guided the black/white/grey Apple glass Light & Dark redesign with minimal semantic green/red status cues, added the navbar Disconnect button, removed header ETH/HBAR clutter, and verified `npx hardhat test`, `npm test`, `tsc --noEmit`, `npm run build`, and live browser flows at `http://localhost:3000`.

---

## 3. Spec-Driven Workflow, Planning Artifacts & Prompts

Instead of an external tool like OpenSpec, Kiro, or spec-kit, we kept custom Markdown specification and planning artifacts directly inside [`./specs/`](./specs/) in this repository so every AI prompt stayed anchored to explicit requirements:
- [`specs/00-hackathon-compliance.md`](./specs/00-hackathon-compliance.md) — Track rules, Hedera (`x402`, P&L, HCS), ENSv2 (`UniversalResolverV2`), ParticleCS Bloxchain (`ALLOWED` vs. `REJECTED` proofs), and demo video checklist.
- [`specs/01-option-b-architecture.md`](./specs/01-option-b-architecture.md) — Multi-chain system diagram, ENSv2 policy resolution flow, Bloxchain governance rules, 10-minute sliding-window monitor design, x402 revenue/cost accounting, and phased build plan.

### Key Prompts & Engineering Directions Given to AI
1. **Architecture & Compliance Setup (`specs/`):**
   - *"Create compliance and technical architecture specs for Option B (Hedera + ENSv2 + ParticleCS Bloxchain) following Classic Track rules with zero hardcoded addresses and verifiable on-chain proofs."*
2. **Smart Contracts & Partner Setups (`contracts/`):**
   - *"Write `MockUSDC.sol`, `GuardedYieldPool.sol` with `emergencyWithdraw()` and crash drain hooks, `SentinelEnsResolver.sol` compatible with `UniversalResolverV2`, plus deployment/setup scripts for Bloxchain `BasicAccount` and Sepolia ENSv2."*
3. **Real On-Chain Discovery, Risk Engine & Hedera Payments (`agent/`):**
   - *"Remove any hardcoded fallback targets or fake `x402` bypasses. Query Aave V3, Compound V3, Bonzo Finance, and ENSv2 live at runtime, enforce the 5-tier exploit detector, settle real Hedera `x402` `0.25 HBAR` checks, and hydrate HCS history."*
4. **Autopilot Vaults, Multi-Pool Split & Crash Simulator Updates (`261a464` – `d90cb18`):**
   - *"Build `SentinelAutopilotVault` / `VaultV2` + `yieldOptimizer.ts` for 1-signature MetaMask deposits with automatic pool splitting, update all guards including Fast Velocity to 100% rescue exit, add Bonzo/SaucerSwap and ENSv2 A2A/MCP records, and add `FEEDBACK.md`."*
5. **Frontend Simplification, Apple Glass Theme & Controls (`web/`):**
   - *"Pull latest repo updates and align the frontend with all backend features without modifying backend files. Simplify terminology for crypto beginners, apply a minimalist Apple-inspired black-and-white/grey frosted glass Light & Dark theme with smooth animations and minimal green/red only for success/safe vs. abort/danger states, add a Disconnect Wallet button, and remove ETH/HBAR pills from the navbar."*
6. **Transparency & Rule Audit (`AI_ATTRIBUTION.md`):**
   - *"Update `AI_ATTRIBUTION.md` so it honestly reflects both AI code generation/assistance and real human involvement, lists every file and spec artifact clearly, and satisfies all Attribution, Involvement, and Spec-Driven rules."*

---

## 4. Complete File-by-File Attribution Log

*Labels used below:* **AI-Generated + Human-Reviewed** (AI wrote initial file/code from team specs; team reviewed, tested, and adjusted), **Co-authored (Human + AI)** (shared iterative edits, debugging, or parameters between team and AI), **Human-Created** (team-authored config/feedback/keys).

### Specs, Root Config & Docs
| File(s) | Role | Attribution Status | What Was AI-Assisted vs. Team-Driven |
| :--- | :--- | :--- | :--- |
| `.gitignore`, `web/.env.local.example`, `agent/.env.example`, `contracts/.env.example` | Ignore rules & env templates | Co-authored (Human + AI) | Team defined required env keys and zero-secret rules; AI drafted templates |
| `specs/00-hackathon-compliance.md` | Rules & partner gates checklist | Co-authored (Human + AI) | Team extracted deadline & track gates; AI structured checklist markdown |
| `specs/01-option-b-architecture.md` | System blueprint & build phases | Co-authored (Human + AI) | Team designed Option B architecture & thresholds; AI drew ASCII diagram & flows |
| `README.md` | Project overview, setup & live proof URLs | Co-authored (Human + AI) | Team verified commands and pasted real Sepolia/HashScan links; AI drafted structure |
| `FEEDBACK.md` | ParticleCS Bloxchain builder feedback | Co-authored (Human + AI) | Team supplied real Sepolia SDK friction points encountered; AI organized write-up |
| `AI_ATTRIBUTION.md` | AI transparency & prompt disclosure | Co-authored (Human + AI) | Team audited rules and edited scope/tone; AI compiled full file inventory & table |

### Smart Contracts, Deploy Scripts & Tests (`/contracts`)
| File(s) | Role | Attribution Status | What Was AI-Assisted vs. Team-Driven |
| :--- | :--- | :--- | :--- |
| `contracts/package.json`, `package-lock.json`, `hardhat.config.ts`, `tsconfig.json` | Hardhat & Sepolia config | AI-Generated + Human-Reviewed | Team configured Sepolia RPC/compiler target; AI generated project config |
| `contracts/contracts/MockUSDC.sol` | 6-decimal ERC-20 testnet asset | AI-Generated + Human-Reviewed | AI generated OpenZeppelin ERC-20; team added faucet/Treasury minting flow |
| `contracts/contracts/GuardedYieldPool.sol` | Share-based yield & emergency rescue pool | Co-authored (Human + AI) | AI wrote Solidity implementation; team updated crash/rescue liquidity behavior |
| `contracts/contracts/SentinelAutopilotVault.sol` | Single-signature Autopilot vault V1 | AI-Generated + Human-Reviewed | AI drafted SafeERC20 vault logic from team spec; team deployed & verified live |
| `contracts/contracts/SentinelAutopilotVaultV2.sol` | Multi-pool split Autopilot vault V2 | Co-authored (Human + AI) | AI generated Solidity V2 split contract; team reviewed allocation & withdraw guards |
| `contracts/contracts/SentinelEnsResolver.sol` | Custom Sepolia ENSv2 resolver | AI-Generated + Human-Reviewed | AI wrote ENSIP-10/EIP-137 methods; team chose record keys & deployed resolver |
| `contracts/contracts/test/MockAutopilotTargets.sol` | Mock pool targets for Hardhat tests | AI-Generated + Human-Reviewed | AI scaffolded mock contracts for test cases; team verified `hardhat test` runs |
| `contracts/scripts/deploy-pools.ts`, `deploy-upgraded-pools.ts`, `deploy-autopilot-vault.ts`, `deploy-autopilot-vault-v2.ts` | Live Sepolia deployment scripts | Co-authored (Human + AI) | AI wrote deployment TypeScript; team executed live deployments & updated addresses |
| `contracts/scripts/setup-bloxchain.mts` | Bloxchain `BasicAccount` permission setup | Co-authored (Human + AI) | AI wired `@bloxchain/sdk` batch helpers; team tested ALLOWED vs. REJECTED txs live |
| `contracts/scripts/setup-ensv2.mts`, `update-ensv2-records.mts` | ENSv2 registration & A2A/MCP text-record sync | Co-authored (Human + AI) | AI generated commit-reveal & resolver scripts; team registered `sentinelyield.eth` |
| `contracts/test/GuardedYieldPool.test.ts`, `SentinelAutopilotVault.test.ts`, `SentinelAutopilotVaultV2.test.ts` | Solidity contract test suites | AI-Generated + Human-Reviewed | Team defined rescue/drain test assertions; AI generated Hardhat/Chai test suites |

### Autonomous Agent Backend (`/agent`)
| File(s) | Role | Attribution Status | What Was AI-Assisted vs. Team-Driven |
| :--- | :--- | :--- | :--- |
| `agent/package.json`, `package-lock.json`, `tsconfig.json` | Agent runtime dependencies & TS config | AI-Generated + Human-Reviewed | Team selected partner SDKs and build scripts; AI configured package setup |
| `agent/scripts/setup-hedera.ts` | Hedera Testnet wallet & HCS topic setup | Co-authored (Human + AI) | AI wrote `@hiero-ledger/sdk` bootstrap script; team provisioned live Testnet IDs |
| `agent/src/anomalyDetector.ts` | 5-tier sliding-window risk & guard engine | Co-authored (Human + AI) | Team calibrated thresholds & 100% rescue exit policy; AI implemented detector logic |
| `agent/src/yieldOptimizer.ts` | Risk-adjusted multi-pool split optimizer | AI-Generated + Human-Reviewed | AI wrote split/APY optimization code from team rules; team verified math & tests |
| `agent/src/poolDiscovery.ts` | Live Aave V3, Compound V3 & GuardedPool discovery | Co-authored (Human + AI) | Team enforced zero hardcoded pools; AI implemented `viem` registry queries |
| `agent/src/bonzoService.ts` | Live Hedera Bonzo Finance & SaucerSwap DeFi feed | AI-Generated + Human-Reviewed | AI wrote Hedera DeFi API/contract readers; team verified live Testnet data |
| `agent/src/realStaker.ts` | Supply, withdraw & delegated rescue executor | Co-authored (Human + AI) | AI wrote calldata builders; team debugged and fixed Sepolia Pool A/B rescue txs |
| `agent/src/autopilotService.ts` | Autopilot 1-sign workflow & Treasury faucet | Co-authored (Human + AI) | AI generated orchestration handlers; team configured Treasury `0xFAa404D8` & faucet |
| `agent/src/poolMonitor.ts` | 25-second continuous exploit monitor | Co-authored (Human + AI) | AI wrote interval monitor & HCS alert dispatcher; team verified multi-caller exits |
| `agent/src/ensService.ts` | Live ENSv2 `UniversalResolverV2` & A2A/MCP reader | AI-Generated + Human-Reviewed | AI implemented batched ENSIP text-record resolution; team synced runtime policy |
| `agent/src/hederaService.ts` | Hedera HCS topic logger & Mirror Node P&L ledger | AI-Generated + Human-Reviewed | AI integrated `@hiero-ledger/sdk` & Mirror Node hydration; team verified HashScan proofs |
| `agent/src/bloxchainExecutor.ts` | Sepolia Bloxchain guardrail tx executor | Co-authored (Human + AI) | AI wrote `GuardController` tx runner & `explainError` decoding; team tested live proofs |
| `agent/src/x402Hedera.ts` | Hedera `x402` HTTP 402 server & auto-payer | Co-authored (Human + AI) | AI integrated `@x402/core` + `@x402/hedera`; team set `0.25 HBAR` fee & checked P&L |
| `agent/src/server.ts` | Express API & HTTP 402 routes | Co-authored (Human + AI) | Team specified REST endpoints; AI generated Express handlers & validation |
| `agent/test/anomalyDetector.test.ts`, `yieldOptimizer.test.ts` | Node unit test suites | AI-Generated + Human-Reviewed | Team reviewed test expectations and ran `npm test`; AI wrote test assertions |

### Next.js Frontend & Read APIs (`/web`)
| File(s) | Role | Attribution Status | What Was AI-Assisted vs. Team-Driven |
| :--- | :--- | :--- | :--- |
| `web/package.json`, `package-lock.json`, `next.config.mjs`, `postcss.config.mjs`, `tailwind.config.ts`, `tsconfig.json`, `next-env.d.ts` | Next.js 15 + Tailwind configuration | AI-Generated + Human-Reviewed | Standard Next.js/Tailwind setup files generated for the workspace |
| `web/src/app/api/ens/resolve/route.ts`, `web/src/app/api/network/live/route.ts` | Read-only Sepolia ENSv2 & pool discovery APIs | Co-authored (Human + AI) | Team enforced read-only no-key architecture; AI wrote `viem` & Mirror Node routes |
| `web/src/types/sentinel.ts` | Shared frontend TypeScript models | Co-authored (Human + AI) | AI kept TypeScript interfaces synced with agent JSON structures under team review |
| `web/src/app/globals.css`, `web/src/app/layout.tsx` | Frosted glass Light/Dark tokens, smooth motion & pre-paint theme init | Co-authored (Human + AI) | Team directed Apple-style black/white/grey palette & minimal green/red accents; AI wrote CSS & keyframes |
| `web/src/components/AppleNav.tsx` | Responsive navbar, tabs, Disconnect & theme toggle | Co-authored (Human + AI) | Team requested Disconnect button, clean tabs & ETH/HBAR pill removal; AI wrote TSX |
| `web/src/app/page.tsx` | Main operational console (`Overview`, `All Vaults`, `Safety & Proofs`, `Live Demo`) | Co-authored (Human + AI) | Team directed plain language, Autopilot UX, MetaMask balance isolation & zero backend edits; AI wrote React views & handlers |
| `web/src/components/TvlVelocityChart.tsx` | Live vaults summary card | AI-Generated + Human-Reviewed | Team directed plain safety labels & utilization bars; AI generated component markup |
| `web/src/components/AppleProductTour.tsx` | Interactive "What If" liquidity crash simulator | AI-Generated + Human-Reviewed | Team requested simple drop simulator linked to live policy; AI built slider component |
| `web/src/components/EnsGuardrailPanel.tsx` | 5-tier rules, Bloxchain lock, ENSv2 & A2A/MCP panel | Co-authored (Human + AI) | AI wrote component UI; team directed simplified judge verification flow |
| `web/src/components/HederaLedgerPanel.tsx` | Hedera `x402` P&L summary & HCS receipts table | Co-authored (Human + AI) | AI built filterable ledger & profit bar; team verified live P&L numbers |
| `web/src/components/DemoLabPanel.tsx` | 3-step Pool A/B crash simulator | Co-authored (Human + AI) | Team directed simplified 3-step Pool B drain & auto-rescue demo; AI wrote TSX flow |

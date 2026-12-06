# How We Used AI in SentinelYield (AI Attribution)

We built SentinelYield for **ETHGlobal Agentic Markets** (Classic "From Scratch" Track, Option B: Hedera, ENS, and ParticleCS Bloxchain).

We used AI coding tools during development as a coding helper, not to build the project without us. This file explains clearly what our team did, what parts AI helped us write, and the specs and prompts we used to guide it.

---

## 1. What Our Team Did vs. How AI Helped

### Our Team's Work (Human Input and Decisions)
- **Project idea and partner choice:** We came up with the idea for SentinelYield after seeing how slow manual withdrawals are when a lending pool starts crashing. We chose Option B (Hedera + ENSv2 + ParticleCS Bloxchain) so the app has real on-chain guardrails, verifiable identity, and paid safety checks.
- **Safety rules and numbers:** We decided the 5 safety rules and thresholds ourselves (like pulling 100% of funds out if TVL drops fast by 15% in 2 minutes, 30% sustained drain, or 50% in 10 minutes, blocking pools over 92% full, and checking oracle price drift over 5%). We also set the Hedera x402 fee (`0.25 HBAR`) so the agent stays net profitable.
- **Testnet setup and live transactions:** Our team set up the Sepolia and Hedera Testnet wallets (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`, Hedera `0.0.11073932`, `0.0.11750162`, HCS Topic `0.0.11750161`), registered `sentinelyield.eth` on Sepolia ENSv2, deployed the contracts and pools live, configured the Bloxchain `BasicAccount` (`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`) rules, tested allowed and blocked actions in MetaMask, and checked the transaction receipts on Etherscan and HashScan.
- **UI direction and simplicity:** We asked for a simple design that people with no crypto background can understand. We guided every UI change, including plain words instead of DeFi jargon, the black-and-white frosted glass look with light and dark modes, minimal green/red colors only for safe/success and blocked/error states, the Pool A/B Live Demo flow, removing clutter from the navbar, and adding a working Disconnect Wallet button.
- **Testing and code checks:** We ran `npx hardhat test`, the agent unit tests, `npx tsc --noEmit`, and `npm run build`, checked the pages live in the browser at `http://localhost:3000`, and recorded our own human-voiced demo video.

### How AI Tools Assisted Us
- We used AI coding assistants inside our editor and CLI to speed up repetitive setup code, Solidity syntax, TypeScript types, SDK glue code (`@bloxchain/sdk`, `@hiero-ledger/sdk`, `@x402/hedera`, `viem`), CSS styling, and unit test starters.
- Every file AI helped write was checked, edited, compiled, and tested by us against real Sepolia and Hedera testnets. We did not use any private pre-written codebases, only standard public npm packages.

---

## 2. Spec-Driven Planning and Prompts Used

Before coding, we wrote down our compliance rules and system architecture in the [`./specs/`](./specs/) folder so the AI followed our exact plan instead of guessing:
- [`specs/00-hackathon-compliance.md`](./specs/00-hackathon-compliance.md): Lists every ETHGlobal rule and partner check (Hedera x402 + P&L + HCS, ENSv2 `UniversalResolverV2`, Bloxchain allowed vs. rejected actions, and demo video requirements).
- [`specs/01-option-b-architecture.md`](./specs/01-option-b-architecture.md): Draws out our architecture between Sepolia, Hedera Testnet, the Node agent, and the Next.js web app.

Here are the main steps and prompts we gave the AI as we built the project:
1. **Contracts and Setup Scripts:** Asked the AI to help write `MockUSDC.sol`, `GuardedYieldPool.sol` (with `emergencyWithdraw()` and crash test hooks), `SentinelEnsResolver.sol`, and the deployment scripts (`setup-bloxchain.mts`, `setup-ensv2.mts`) matching our architecture spec.
2. **Removing Hardcodes and Adding Real Discovery:** Directed the AI to remove all hardcoded fallback pool addresses and simulated `x402` bypasses, and instead query Aave V3, Compound V3, Bonzo Finance, and ENSv2 live at runtime while storing the 5-tier safety checks in `anomalyDetector.ts`.
3. **One-Signature Autopilot Vaults (`SentinelAutopilotVault` and `VaultV2`):** Directed the AI to build and wire the vault contracts with `yieldOptimizer.ts` and `autopilotService.ts` so a user only confirms once in MetaMask and the agent splits and rescues funds across pools automatically.
4. **Simple Frontend and Design:** Gave direct prompts to simplify the site for beginners, pull latest backend features without changing backend code, switch to a minimal black/white/grey frosted glass light and dark theme with smooth animations and minimal green/red for success and errors, add a Disconnect Wallet button, and remove ETH/HBAR numbers from the top navbar.
5. **Attribution Review:** Asked to update `AI_ATTRIBUTION.md` in plain, clear language covering every file, our team's direct input, and our spec/prompt history.

---

## 3. File-by-File Attribution

### Specs and Docs
| File | What It Does | Team Input vs. AI Help |
| :--- | :--- | :--- |
| `specs/00-hackathon-compliance.md` | Hackathon & partner checklist | Team set the rules and requirements; AI formatted the markdown list |
| `specs/01-option-b-architecture.md` | Technical plan & diagram | Team designed the multi-chain architecture; AI wrote out the diagram and steps |
| `README.md` | Setup instructions & explorer links | Team ran commands and pasted real Sepolia/Hedera tx links; AI helped format the doc |
| `AI_ATTRIBUTION.md` | This AI disclosure file | Team specified what was human-made vs. AI-assisted and reviewed every line |

### Smart Contracts and Scripts (`/contracts`)
| File | What It Does | Team Input vs. AI Help |
| :--- | :--- | :--- |
| `contracts/hardhat.config.ts`, `package.json`, `tsconfig.json`, `.env.example` | Hardhat project config | Team picked Sepolia settings and env keys; AI drafted the initial config files |
| `contracts/contracts/MockUSDC.sol` | Testnet 6-decimal USDC token | Team added faucet/treasury mint needs; AI helped write the OpenZeppelin ERC-20 code |
| `contracts/contracts/GuardedYieldPool.sol` | Lending pool with rescue & crash test hook | Team designed pool shares, rescue rules & demo drain hook; AI helped write Solidity |
| `contracts/contracts/SentinelAutopilotVault.sol` | Autopilot vault V1 | Team planned single-sign vault deposit and rescue flow; AI helped write contract code |
| `contracts/contracts/SentinelAutopilotVaultV2.sol` | Multi-pool split vault V2 | Team planned multi-pool allocation and withdraw support; AI helped write Solidity state logic |
| `contracts/contracts/SentinelEnsResolver.sol` | ENSv2 resolver for agent policy | Team chose ENSIP record fields; AI helped write the resolver contract code |
| `contracts/contracts/test/MockAutopilotTargets.sol` | Test mocks for Hardhat | Team defined test cases; AI generated mock contracts |
| `contracts/scripts/deploy-pools.ts`, `deploy-upgraded-pools.ts`, `deploy-autopilot-vault.ts`, `deploy-autopilot-vault-v2.ts` | Sepolia deploy scripts | Team deployed live contracts and checked addresses; AI helped write deploy scripts |
| `contracts/scripts/setup-bloxchain.mts` | Bloxchain permission setup & test | Team chose allowed/rejected targets and ran live checks; AI integrated `@bloxchain/sdk` |
| `contracts/scripts/setup-ensv2.mts` | Sepolia ENSv2 registration | Team registered `sentinelyield.eth` on Sepolia; AI wrote the commit-reveal script steps |
| `contracts/test/GuardedYieldPool.test.ts`, `SentinelAutopilotVault.test.ts`, `SentinelAutopilotVaultV2.test.ts` | Contract unit tests | Team picked scenarios to test and ran `hardhat test`; AI drafted test blocks |

### Agent Service (`/agent`)
| File | What It Does | Team Input vs. AI Help |
| :--- | :--- | :--- |
| `agent/package.json`, `tsconfig.json`, `.env.example` | Node/TypeScript agent config | Team set ports and env layout; AI set up the initial config files |
| `agent/scripts/setup-hedera.ts` | Hedera HCS topic & account setup | Team created Hedera Testnet accounts & topic; AI wrote `@hiero-ledger/sdk` calls |
| `agent/src/anomalyDetector.ts` | 5-tier exploit detection rules | Team chose all risk thresholds & 100% rescue logic; AI helped code sliding windows |
| `agent/src/yieldOptimizer.ts` | Multi-pool split calculator | Team decided split strategy and safety caps; AI wrote TypeScript sorting/math helpers |
| `agent/src/poolDiscovery.ts` | Live Aave, Compound, Bonzo & pool scanner | Team required zero hardcoded pools; AI wrote `viem` registry queries |
| `agent/src/realStaker.ts` | On-chain supply, withdraw & emergency exit | Team tested MetaMask & delegated rescue flows on Sepolia; AI helped encode calldata |
| `agent/src/autopilotService.ts` | Autopilot orchestration & test faucet | Team designed Pool A/B demo flow and Treasury faucet; AI drafted Express service handlers |
| `agent/src/poolMonitor.ts` | Background monitor (25s loop) | Team tuned cooldowns and auto-exit behavior; AI wrote polling loop and HCS logging |
| `agent/src/ensService.ts` | ENSv2 live record reader | Team specified policy syncing from `UniversalResolverV2`; AI wrote batched RPC calls |
| `agent/src/hederaService.ts` | Hedera HCS logs & P&L ledger | Team set revenue vs. cost tracking rules; AI integrated `@hiero-ledger/sdk` & Mirror Node |
| `agent/src/bloxchainExecutor.ts` | Bloxchain allowed/rejected live test | Team verified live guardrails on Etherscan; AI wrote `GuardController` tx runner |
| `agent/src/x402Hedera.ts` | Hedera `x402` endpoint & auto-pay | Team set `0.25 HBAR` check pricing and live payer/treasury flow; AI wired `@x402/hedera` |
| `agent/src/server.ts` | Express API routes | Team planned all API endpoints; AI helped write the Express routes and error handling |
| `agent/test/anomalyDetector.test.ts`, `yieldOptimizer.test.ts` | Agent unit tests | Team verified test coverage with `npm test`; AI helped draft unit tests |

### Web Dashboard (`/web`)
| File | What It Does | Team Input vs. AI Help |
| :--- | :--- | :--- |
| `web/src/app/api/ens/resolve/route.ts`, `web/src/app/api/network/live/route.ts` | Next.js read-only RPC API routes | Team enforced zero private keys and live queries; AI wrote `viem` / Mirror Node handlers |
| `web/src/types/sentinel.ts` | TypeScript interfaces for UI | Team defined shared pool/policy models; AI kept types in sync with agent JSON |
| `web/src/app/globals.css`, `web/src/app/layout.tsx` | Frosted glass theme, Light/Dark mode & animations | Team chose Apple-inspired black/white/grey look and minimal green/red colors; AI wrote CSS tokens & theme script |
| `web/src/components/AppleNav.tsx` | Top navbar, tabs, Disconnect & theme toggle | Team designed clean navbar controls (no ETH/HBAR clutter, working Disconnect); AI wrote component TSX |
| `web/src/app/page.tsx` | Main web app (`Overview`, `All Vaults`, `Safety & Proofs`, `Live Demo`) | Team directed plain language, 1-click Autopilot UX, disconnect state reset & zero backend changes; AI wrote React views and MetaMask calls |
| `web/src/components/TvlVelocityChart.tsx` | Live vaults summary list | Team requested clear utilization & safety badges; AI styled list rows |
| `web/src/components/AppleProductTour.tsx` | Interactive "What If" drop simulator | Team asked for a simple crash simulator for beginners; AI coded slider logic |
| `web/src/components/EnsGuardrailPanel.tsx` | 5-tier rules, Bloxchain & ENSv2 check panel | Team wanted easy 1-click proof verification for judges; AI built UI cards |
| `web/src/components/HederaLedgerPanel.tsx` | Hedera P&L & HCS receipt log | Team asked for clear profit summary & HashScan links; AI built filterable table |
| `web/src/components/DemoLabPanel.tsx` | 3-step Pool A/B crash simulator | Team directed the live Pool B crash & Pool A rescue demo steps; AI built interactive flow |

# SentinelYield — Autonomous Multi-Pool Yield & Exploit-Defense Agent

> **Event:** ETHGlobal Agentic Markets (Async Hackathon, Dec 3 – Dec 10, 2026)  
> **Track:** Classic ("From Scratch")  
> **Target Partner Prizes (Option B):** **Hedera** | **ENS (ENSv2)** | **ParticleCS (Bloxchain Protocol)**

## Overview

DeFi lending and liquidity pools continue to suffer hundreds of millions of dollars in losses from oracle manipulation, cross-chain collateral contagion, precision/rounding bugs, and admin/multisig compromises. Depositors either chase yield manually or risk losing principal during multi-minute exploits and bank-run liquidity crunches.

**SentinelYield** is an autonomous AI yield-and-defense agent where users deposit capital once and let the agent:
1. **Allocate across multiple lending/yield pools** to maximize risk-adjusted returns.
2. **Continuously monitor pool health** (TVL velocity, utilization spikes, oracle divergence).
3. **Automatically execute an emergency withdrawal** if an abnormality is detected (e.g., pool liquidity drops `>= 50%` within 10 minutes), rescuing remaining available liquidity before it is drained.
4. **Operate strictly inside on-chain guardrails** via **ParticleCS Bloxchain Protocol** (preventing rogue or hallucinated agent transactions on-chain).
5. **Maintain verifiable identity, risk policies & discoverability** via **ENSv2** on Ethereum Sepolia (ENSIP-25 / ENSIP-26 / Enhanced Access Control).
6. **Settle fees, pay for risk telemetry, and log immutable rescue proofs** via **Hedera (`x402` + HCS + Hedera Agent Kit)** while maintaining positive net P&L (*Most Profitable Agent*).

---

## Hackathon Compliance & Transparency

- **Classic Track Declaration:** All project-specific code, specifications, contracts, and UI in this repository were initiated after the ETHGlobal Agentic Markets kickoff (`Dec 3, 2026 17:00 UTC`).
- **AI Tool Disclosure:** See [`AI_ATTRIBUTION.md`](./AI_ATTRIBUTION.md) for a complete, file-level log of AI-assisted development.
- **Specifications & Prompts:** See [`/specs`](./specs/) for all planning and spec-driven development artifacts.
- **Partner Feedback:** Partner feedback notes and submission links will be documented prior to submission.

---

## Repository Structure (Planned)

```text
Async Hackathon/
├── specs/                  # Spec-driven design, compliance checklists & architecture
├── contracts/              # Testnet yield/lending pools & Bloxchain guardrail config (Sepolia)
├── agent/                  # Autonomous yield allocator, anomaly watcher & x402/Hedera service
├── web/                    # Live Next.js dashboard (ENSv2 resolution, P&L, pool monitor, rescue demo)
├── AI_ATTRIBUTION.md       # Transparent log of human direction vs. AI assistance
└── README.md               # Project overview, setup, live links & explorer tx proofs
```

*(Setup instructions, deployed contract addresses, HashScan/Sepolia explorer links, and live demo URL will be added as each module is built and deployed.)*

# ParticleCS Bloxchain Protocol — Builder Feedback

- **Project:** SentinelYield — Autonomous Cross-Protocol Liquidity Risk Guardian & Profit-Positive DeFi Agent
- **Packages Used:** `@bloxchain/contracts` (`latest`), `@bloxchain/sdk` (`latest`)
- **Network & Governed Account:** Ethereum Sepolia (`chainId: 11155111`), `BasicAccount` at [`0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11`](https://sepolia.etherscan.io/address/0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11)
- **Role Architecture Used:** Multi-actor split with `owner` (`0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400`), dedicated `broadcaster`, and `recovery` actors enforcing `GuardController` + `RuntimeRBAC` target/function whitelists.

---

## 1. What Worked Well

1. **Multi-Actor Authority Without Shared Private Keys:**
   Separating the `owner`, operational `broadcaster`, and `recovery` roles inside `BasicAccount` gave SentinelYield real defense-in-depth: even if the autonomous agent key is compromised, it can only invoke explicitly whitelisted targets (`GuardedYieldPool` A/B and `MockUSDC`) and selectors registered under its `RuntimeRBAC` role bitmap.
2. **EIP-712 Meta-Transaction Separation (`MetaTransactionSigner`):**
   Generating an EIP-712 signed meta-transaction (`SIGN_META_REQUEST_AND_APPROVE` / `SIGN_META_APPROVE`) from an authorized signer and having the separate `broadcaster` submit `executeWithTimeLock(...)` mapped cleanly onto our autonomous monitoring loop.
3. **Human-Readable Revert Decoding (`explainError`):**
   Using `explainError` in both [`contracts/scripts/setup-bloxchain.mts`](contracts/scripts/setup-bloxchain.mts) and [`agent/src/bloxchainExecutor.ts`](agent/src/bloxchainExecutor.ts) saved significant debugging time when validating custom errors such as unauthorized targets (`GuardController` target/function rejections) versus gas or signature mismatches.

---

## 2. Friction Points & Rough Edges Encountered

1. **`@bloxchain/contracts/official-deployed-addresses.json` Lookup Ergonomics:**
   Resolving official factory/implementation addresses required reading `node_modules/@bloxchain/contracts/official-deployed-addresses.json` directly via filesystem path helpers alongside `getOfficialAddress` / `resolveOfficialNetwork` / `getOfficialBasicMint`. Exporting typed network helper constants directly from `@bloxchain/sdk` (e.g. `OFFICIAL_ADDRESSES.sepolia`) would eliminate manual JSON path resolution in TypeScript ESM projects.
2. **2-Step Function Schema Registration + Role Assignment Ordering:**
   Enabling a governed agent to call arbitrary protocol selectors (like `emergencyWithdraw` / `withdraw` / `approve`) required a non-trivial multi-transaction bootstrap:
   - First encoding `encodeRegisterFunction(...)` + `encodeAddTargetToWhitelist(...)` into `GuardConfigActionType` batches, and
   - Separately calling `RuntimeRBAC` batch helpers (`encodeAddFunctionToRole(...)`, `createBitmapFromActions(...)`, `roleConfigBatchExecutionParams(...)`).
   When one action in a batch missed an action bit in the bitmap (`TxAction`), reverts were subtle until `explainError` decoded them. A higher-level "policy preset" builder (`grantAgentTargetFunction(role, target, abiSignature, actions)`) in `@bloxchain/sdk` would make onboarding much faster.
3. **`executeWithTimeLock` vs. Instant Execution Mental Model:**
   Even when a GuardController rule permits immediate execution after meta-tx signing, the distinction between `REQUEST` -> `WAIT` -> `APPROVE` -> `EXECUTE` vs. single-step `SIGN_META_REQUEST_AND_APPROVE` took careful inspection of SDK helper methods (`metaTxDeadlineFor`, `guardConfigBatchExecutionParams`, `GUARD_CONTROLLER_OPERATION_TYPES`). Clearer flowcharts for "1-step emergency AI action" vs "2-step human review-before-settle" in the SDK docs would help hackathon builders tremendously.
4. **Broadcaster Gas & Nonce Race Management in Live Agent Loops:**
   In an autonomous watchdog scanning every 25s, rapid sequential `GuardController` submissions can clash on broadcaster nonces or underestimate `basicFactorySendGasLimit` when inner DeFi `withdraw()` calls emit multiple ERC-20 transfer events. Providing an optional gas multiplier parameter directly on `GuardController` execution helpers would reduce simulation flakiness.

---

## 3. Concrete Improvement Suggestions

- **Add a High-Level Policy Builder in `@bloxchain/sdk`:** A fluent builder such as `account.allow(role).call(targetAddress, "deposit(uint256)")` that compiles both `GuardController` registration/whitelist actions and `RuntimeRBAC` bitmap updates into one batched transaction.
- **Built-In Sepolia & Mainnet Preset Exports:** Export ready-to-import chain presets (including `BasicFactory` addresses) straight from `@bloxchain/sdk` without `fs.readFileSync` on `node_modules`.
- **Dry-Run Pre-Flight Method:** A `.simulateGuardedCall(...)` helper that returns `{ allowed: boolean, reason: string, missingPermission?: ... }` before broadcasting an intentionally tested or guarded transaction on-chain.
- **Official Explorer & Event Indexing Utilities:** A small helper that parses receipt logs into structured `{ action, target, selector, actor }` objects for instant UI audit trails.

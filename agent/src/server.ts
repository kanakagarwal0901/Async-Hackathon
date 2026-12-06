import cors from "cors";
import * as dotenv from "dotenv";
import express from "express";
import { Address, isAddress } from "viem";
import { PoolAnomalyDetector } from "./anomalyDetector.js";
import { AutopilotService } from "./autopilotService.js";
import { BloxchainPoolExecutor } from "./bloxchainExecutor.js";
import { resolveAgentEnsOnSepolia } from "./ensService.js";
import { HederaAgentService } from "./hederaService.js";
import { getAgentSepoliaAddress } from "./poolDiscovery.js";
import { PoolMonitorService } from "./poolMonitor.js";
import { RealPoolStaker } from "./realStaker.js";
import { HederaX402Engine } from "./x402Hedera.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT || 4020);
const SEPOLIA_RPC_URL =
  process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const X402_PRICE_TINYBAR = (process.env.X402_PRICE_TINYBAR || "25000000").trim(); // 0.25 HBAR default

const detector = new PoolAnomalyDetector();
const hedera = new HederaAgentService();
const x402Engine = new HederaX402Engine();
const bloxchain = new BloxchainPoolExecutor();
const staker = new RealPoolStaker();
const autopilot = new AutopilotService();
const monitor = new PoolMonitorService(detector, staker, hedera, autopilot);

function parseCallerAddress(raw: unknown): Address | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return isAddress(trimmed) ? (trimmed as Address) : null;
}

app.get("/api/health", (_req, res) => {
  const snapshotState = monitor.getSnapshotState();
  res.json({
    ok: true,
    service: "SentinelYield Autonomous Pool Discovery & Protection Agent",
    hederaAccountId: process.env.HEDERA_ACCOUNT_ID?.trim() || null,
    sepoliaAddress: getAgentSepoliaAddress(),
    activeCallerAddress: snapshotState.discovery.callerAddress,
    governedAccount: bloxchain.getGovernedAccount(),
    autopilotVaultAddress: autopilot.getVaultAddress(),
    capabilities: {
      bloxchainOnChainReady: bloxchain.isConfigured(),
      hederaX402Ready: x402Engine.isConfigured(),
      realStakerReady: staker.isConfigured(),
      autopilotReady: autopilot.isConfigured(),
      monitorActive: snapshotState.monitor.active,
      x402PriceHbar: Number(X402_PRICE_TINYBAR) / 100_000_000,
      x402PriceTinybar: X402_PRICE_TINYBAR,
    },
    policy: detector.getPolicy(),
  });
});

app.get("/api/ens/resolve", async (req, res) => {
  const name = String(req.query.name || process.env.AGENT_ENS_NAME || "").trim();
  if (!name) {
    res.status(400).json({ error: "Provide ?name=<agent>.eth" });
    return;
  }
  const result = await resolveAgentEnsOnSepolia(name, SEPOLIA_RPC_URL);
  res.json(result);
});

/**
 * Discovers live on-chain pools across Aave V3 Sepolia, Compound V3 Sepolia,
 * and Bonzo Finance Hedera Testnet — tracking staked positions for the given ?caller=0x... address.
 */
app.get("/api/pools/discover", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.query.caller);
    const currentState = monitor.getSnapshotState();
    const callerChanged =
      caller && currentState.discovery.callerAddress?.toLowerCase() !== caller.toLowerCase();
    const forceFresh =
      req.query.fresh === "1" || currentState.discovery.pools.length === 0 || Boolean(callerChanged);
    const state = forceFresh
      ? await monitor.scanNow(
          caller ? `Live discovery for caller ${caller.slice(0, 6)}...${caller.slice(-4)}` : "Live on-chain pool discovery",
          caller
        )
      : currentState;
    res.json({
      policy: detector.getPolicy(),
      ...state,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to discover live on-chain pools",
    });
  }
});

app.get("/api/monitor/status", (_req, res) => {
  res.json({
    policy: detector.getPolicy(),
    ...monitor.getSnapshotState(),
  });
});

/**
 * Registers which caller address the continuous monitor watches for live staked positions.
 */
app.post("/api/monitor/watch", async (req, res) => {
  const caller = parseCallerAddress(req.body?.callerAddress);
  if (!caller) {
    res.status(400).json({ error: "Provide valid Sepolia callerAddress (0x...)." });
    return;
  }
  const state = await monitor.scanNow(`Switched monitored caller to ${caller}`, caller);
  res.json({
    policy: detector.getPolicy(),
    ...state,
  });
});

/**
 * Triggers an immediate real-time on-chain scan of all discovered & staked pools.
 */
app.post("/api/monitor/scan", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "On-demand real-time scan";
    const state = await monitor.scanNow(reason, caller);
    res.json({
      policy: detector.getPolicy(),
      ...state,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Monitor scan failed",
    });
  }
});

/**
 * Live Multi-Pool Profit Optimizer Preview: calculates exact water-filling split
 * across all healthy pools for `symbol` and `amount` using live on-chain TVL, utilization, and APY.
 */
app.post("/api/autopilot/preview", async (req, res) => {
  try {
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim() : "";
    const amount = Number(req.body?.amount);
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!symbol || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: "Provide token symbol and positive amount." });
      return;
    }
    const currentState = monitor.getSnapshotState();
    const state =
      currentState.discovery.pools.length === 0
        ? await monitor.scanNow(`Split optimization check for ${symbol.toUpperCase()}`, caller)
        : currentState;

    const split = autopilot.previewSplit({
      symbol,
      amount,
      pools: state.discovery.pools,
      evaluations: state.evaluations,
      policy: detector.getPolicy(),
    });
    res.json(split);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to compute split preview",
    });
  }
});

/**
 * 1-Signature Autopilot Plan: user specifies ONLY callerAddress, token symbol, and total amount.
 * AI calculates the optimal profit-maximizing multi-pool split and prepares <= 1 MetaMask tx.
 */
app.post("/api/autopilot/prepare", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim() : "";
    const amount = Number(req.body?.amount);
    if (!symbol) {
      res.status(400).json({ error: "Provide token symbol to invest (e.g. ETH, EURS, mUSDC)." });
      return;
    }
    const state = await monitor.scanNow(`AI Autopilot scan for ${symbol.toUpperCase()}`, caller);
    const plan = await autopilot.prepareInvest({
      callerAddress: caller,
      symbol,
      amount,
      pools: state.discovery.pools,
      evaluations: state.evaluations,
      policy: detector.getPolicy(),
    });
    res.json(plan);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to prepare Autopilot plan",
    });
  }
});

/**
 * Executes the AI multi-pool split allocation on-chain after the user's single MetaMask tx.
 */
app.post("/api/autopilot/invest", async (req, res) => {
  try {
    if (!autopilot.isConfigured()) {
      res.status(400).json({ error: "Autopilot Vault / SEPOLIA_PRIVATE_KEY is not configured." });
      return;
    }
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim() : "";
    const amount = Number(req.body?.amount);
    const mode = req.body?.mode === "NATIVE_ETH" ? "NATIVE_ETH" : "ERC20";
    if (!symbol || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: "Provide valid token symbol and positive amount." });
      return;
    }

    const state = await monitor.scanNow(`AI Autopilot split optimization (${symbol.toUpperCase()})`, caller);
    const investResult = await autopilot.executeInvest({
      callerAddress: caller,
      symbol,
      amount,
      mode,
      pools: state.discovery.pools,
      evaluations: state.evaluations,
      policy: detector.getPolicy(),
    });

    const primaryPool = investResult.split.allocations[0];
    const audit = await hedera.logAuditEvent("AUTOPILOT_AI_SPLIT_INVEST", {
      callerAddress: caller,
      symbol: investResult.symbol,
      amount: investResult.amount,
      strategy: investResult.strategy,
      blendedApyBps: investResult.split.blendedApyBps,
      allocations: investResult.split.allocations.map((a) => ({
        poolId: a.poolId,
        poolName: a.poolName,
        sharePct: a.sharePct,
        amount: a.amount,
      })),
      txHash: investResult.txHash,
    });

    monitor.pushEvent({
      type: "STAKE",
      poolId: primaryPool?.poolId,
      poolName:
        investResult.split.allocations.length > 1
          ? `${investResult.split.allocations.length} Pools (${investResult.symbol})`
          : primaryPool?.poolName ?? "Protected Standby",
      message: investResult.detail,
      txHash: investResult.txHash,
      etherscanUrl: investResult.etherscanUrl,
      hcsSequenceNumber: audit.txId,
      hcsHashscanUrl: audit.hashscanUrl,
    });

    const refreshedState = await monitor.scanNow("Post-Autopilot invest balance verification", caller);
    res.json({
      investResult,
      audit,
      state: refreshedState,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "AI Autopilot investment execution failed",
    });
  }
});

/**
 * 1-Click AI Withdraw: settles user's Autopilot Vault (across all split pools) + legacy delegated positions
 * for `symbol` (or "ALL") strictly back to `callerAddress` in minimal transactions.
 */
app.post("/api/autopilot/withdraw", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }
    const symbolRaw = typeof req.body?.symbol === "string" ? req.body.symbol.trim().toUpperCase() : "ALL";
    const targetSym = symbolRaw === "ETH" ? "WETH" : symbolRaw;
    const requestedAmount = Number(req.body?.amount);
    const hasExactAmt = Number.isFinite(requestedAmount) && requestedAmount > 0 && targetSym !== "ALL";
    const unwrapEth = req.body?.unwrapEth !== false;

    const state = await monitor.scanNow(`AI Autopilot withdraw (${symbolRaw})`, caller);
    const matchingPools = state.discovery.pools.filter((p) => {
      const held = (p.userStaked ?? 0) + (p.autopilotStandby ?? 0);
      if (held <= 0) return false;
      if (targetSym === "ALL") return true;
      return (p.symbol || "").toUpperCase() === targetSym;
    });

    if (matchingPools.length === 0) {
      res.status(400).json({
        error: `No active Autopilot or staked balance found for ${symbolRaw}.`,
      });
      return;
    }

    const withdrawals: Array<Record<string, unknown>> = [];
    const fallbackTxRequests: Array<Record<string, unknown>> = [];
    let remainingReq = hasExactAmt ? requestedAmount : Infinity;

    // Group Vault withdrawals by symbol so 1 guardianWithdrawMultiPool tx settles ALL pools for that token!
    const vaultPoolsBySym = new Map<string, typeof matchingPools>();
    for (const p of matchingPools) {
      if ((p.autopilotDeployed ?? 0) + (p.autopilotStandby ?? 0) > 0) {
        const s = (p.symbol || "").toUpperCase();
        const arr = vaultPoolsBySym.get(s) ?? [];
        arr.push(p);
        vaultPoolsBySym.set(s, arr);
      }
    }

    if (autopilot.isConfigured()) {
      for (const [symKey, poolsForSym] of vaultPoolsBySym.entries()) {
        if (remainingReq <= 0) break;
        const takeAmt = Number.isFinite(remainingReq) ? remainingReq : undefined;
        const w = await autopilot.withdrawMultiPoolForToken({
          callerAddress: caller,
          poolsForSymbol: poolsForSym,
          requestedAmount: takeAmt,
          unwrapEth,
        });
        if (w.withdrew) {
          if (Number.isFinite(remainingReq)) remainingReq = Math.max(0, remainingReq - w.amountWithdrawn);
          const audit = await hedera.logAuditEvent("AUTOPILOT_WITHDRAW_SETTLED", {
            callerAddress: caller,
            symbol: symKey,
            poolsCount: poolsForSym.length,
            amountWithdrawn: w.amountWithdrawn,
            txHash: w.txHash,
          });
          monitor.pushEvent({
            type: "WITHDRAW",
            poolId: poolsForSym[0].poolId,
            poolName: poolsForSym.length > 1 ? `${poolsForSym.length} Pools (${symKey})` : poolsForSym[0].poolName,
            message: w.detail,
            txHash: w.txHash,
            etherscanUrl: w.etherscanUrl,
            hcsSequenceNumber: audit.txId,
            hcsHashscanUrl: audit.hashscanUrl,
          });
          withdrawals.push({ ...w, audit });
        }
      }
    }

    for (const pool of matchingPools) {
      if (remainingReq <= 0) break;
      const directHeld = pool.directStaked ?? 0;
      if (directHeld > 0) {
        if (pool.protocol === "Aave V3" && staker.isConfigured()) {
          const dRes = await staker.rescueDelegatedCallerPosition(
            pool,
            caller,
            "AI Autopilot Withdraw Settlement",
            100
          );
          if (dRes.withdrew) {
            if (Number.isFinite(remainingReq)) remainingReq = Math.max(0, remainingReq - dRes.amountWithdrawn);
            const audit = await hedera.logAuditEvent("ONCHAIN_POOL_WITHDRAW", {
              callerAddress: caller,
              poolId: pool.poolId,
              poolName: pool.poolName,
              amountWithdrawn: dRes.amountWithdrawn,
              withdrawTxHash: dRes.withdrawTxHash,
            });
            monitor.pushEvent({
              type: "WITHDRAW",
              poolId: pool.poolId,
              poolName: pool.poolName,
              message: dRes.detail,
              txHash: dRes.withdrawTxHash,
              etherscanUrl: dRes.etherscanUrl,
              hcsSequenceNumber: audit.txId,
              hcsHashscanUrl: audit.hashscanUrl,
            });
            withdrawals.push({ ...dRes, audit });
            continue;
          }
          const prep = await staker.prepareWithdrawForCaller(pool, caller);
          if (prep.txRequest) {
            fallbackTxRequests.push(prep.txRequest as unknown as Record<string, unknown>);
          }
        }
      }
    }

    const refreshedState = await monitor.scanNow("Post-withdraw live balance verification", caller);
    res.json({
      withdrawals,
      fallbackTxRequests,
      state: refreshedState,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "AI Autopilot withdraw failed",
    });
  }
});

/**
 * Sepolia testnet-only helper: agent pays gas to mint test ERC-20 tokens directly to callerAddress.
 */
app.post("/api/autopilot/faucet", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim().toUpperCase() : "EURS";
    const state = await monitor.scanNow("Faucet lookup", caller);
    const pool = state.discovery.pools.find(
      (p) =>
        (p.protocol === "Aave V3" || p.protocol === "GuardedYieldPool") &&
        (p.symbol || "").toUpperCase() === symbol &&
        p.tokenAddress
    );
    if (!pool) {
      res.status(404).json({ error: `Testnet faucet reserve not found for ${symbol}.` });
      return;
    }
    const defaultAmt = symbol === "WETH" ? 0.05 : symbol === "WBTC" ? 0.1 : symbol === "MUSDC" ? 10000 : 500;
    const reqAmt = Number(req.body?.amount);
    const amount = Number.isFinite(reqAmt) && reqAmt > 0 ? reqAmt : defaultAmt;

    const result = await autopilot.mintSepoliaTestTokens({
      callerAddress: caller,
      pool,
      amount,
    });
    const refreshedState = await monitor.scanNow("Post-faucet balance refresh", caller);
    res.json({
      faucet: result,
      state: refreshedState,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Sepolia faucet mint failed",
    });
  }
});

/**
 * Selects the best healthy pool and prepares unsigned Sepolia transactions so ANY calling
 * browser wallet (MetaMask / EIP-1193) can stake & enable autonomous anomaly exit directly.
 */
app.post("/api/stake/prepare", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }

    const state = await monitor.scanNow(`Pre-stake check for caller ${caller.slice(0, 6)}...`, caller);
    const requestedPoolId = typeof req.body?.poolId === "string" ? req.body.poolId.trim() : "";

    let targetPool = state.bestStakeablePool.snapshot;
    let selectionRationale = state.bestStakeablePool.rationale;

    if (requestedPoolId) {
      const found = state.discovery.pools.find((p) => p.poolId === requestedPoolId);
      if (!found) {
        res.status(404).json({ error: `Discovered pool '${requestedPoolId}' not found.` });
        return;
      }
      const ev = state.evaluations.find((e) => e.poolId === found.poolId);
      if (ev?.shouldEmergencyWithdraw) {
        res.status(400).json({
          error: `Safety guardrail blocked staking into ${found.poolName}: ${ev.reason}`,
          evaluation: ev,
        });
        return;
      }
      targetPool = found;
      selectionRationale = `Caller & agent validated ${found.poolName} (${ev?.reason ?? "SAFE"})`;
    }

    if (!targetPool) {
      res.status(400).json({
        error: "No healthy stakeable pool currently satisfies all anomaly & liquidity guardrails.",
      });
      return;
    }

    const defaultAmount = targetPool.symbol === "WETH" ? 0.005 : targetPool.symbol === "WBTC" ? 0.05 : 250;
    const requestedAmt = Number(req.body?.amount);
    const amount = Number.isFinite(requestedAmt) && requestedAmt > 0 ? requestedAmt : defaultAmount;
    const enableAutoExitGuard = req.body?.enableAutoExitGuard !== false;

    const prepared = await staker.prepareStakeForCaller(
      targetPool,
      caller,
      amount,
      enableAutoExitGuard
    );

    res.json({
      selectionRationale,
      ...prepared,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to prepare caller stake transactions",
    });
  }
});

/**
 * Prepares unsigned Sepolia withdraw() calldata so ANY calling user wallet can exit on-chain.
 */
app.post("/api/withdraw/prepare", async (req, res) => {
  try {
    const caller = parseCallerAddress(req.body?.callerAddress);
    if (!caller) {
      res.status(400).json({ error: "Provide valid callerAddress (0x...)." });
      return;
    }

    const state = await monitor.scanNow(`Pre-withdraw check for caller ${caller.slice(0, 6)}...`, caller);
    const requestedPoolId = typeof req.body?.poolId === "string" ? req.body.poolId.trim() : "";
    const targetPool = requestedPoolId
      ? state.discovery.pools.find((p) => p.poolId === requestedPoolId)
      : state.stakedPools[0]?.pool;

    if (!targetPool) {
      res.status(400).json({ error: "No staked pool found for this caller address." });
      return;
    }

    const prepared = await staker.prepareWithdrawForCaller(targetPool, caller);
    if (!prepared.txRequest) {
      res.status(400).json({
        error: `Caller ${caller} holds 0 staked ${targetPool.symbol} in ${targetPool.poolName}.`,
      });
      return;
    }

    res.json(prepared);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to prepare caller withdraw transaction",
    });
  }
});

/**
 * Selects the highest risk-adjusted healthy discovered pool (or specified healthy poolId)
 * and stakes real testnet funds on-chain on Sepolia, then registers it for continuous monitoring.
 */
app.post("/api/stake/auto", async (req, res) => {
  try {
    if (!staker.isConfigured()) {
      res.status(400).json({
        error: "SEPOLIA_PRIVATE_KEY is required in agent/.env to stake real funds on-chain.",
      });
      return;
    }

    const state = await monitor.scanNow("Pre-stake live pool discovery & risk check");
    const requestedPoolId = typeof req.body?.poolId === "string" ? req.body.poolId.trim() : "";

    let targetPool = state.bestStakeablePool.snapshot;
    let selectionRationale = state.bestStakeablePool.rationale;

    if (requestedPoolId) {
      const found = state.discovery.pools.find((p) => p.poolId === requestedPoolId);
      if (!found) {
        res.status(404).json({ error: `Discovered pool '${requestedPoolId}' not found.` });
        return;
      }
      const ev = state.evaluations.find((e) => e.poolId === found.poolId);
      if (ev?.shouldEmergencyWithdraw) {
        res.status(400).json({
          error: `Safety guardrail blocked staking into ${found.poolName}: ${ev.reason}`,
          evaluation: ev,
        });
        return;
      }
      targetPool = found;
      selectionRationale = `User/Agent selected ${found.poolName} (passed anomaly guardrails: ${ev?.reason ?? "SAFE"})`;
    }

    if (!targetPool) {
      res.status(400).json({
        error: "No healthy stakeable pool currently satisfies all anomaly & liquidity guardrails.",
      });
      return;
    }

    const defaultAmount = targetPool.symbol === "WETH" ? 0.005 : targetPool.symbol === "WBTC" ? 0.05 : 250;
    const requestedAmt = Number(req.body?.amount);
    const amount = Number.isFinite(requestedAmt) && requestedAmt > 0 ? requestedAmt : defaultAmount;

    const stakeResult = await staker.stakeInPoolOnChain(targetPool, amount);
    const audit = await hedera.logAuditEvent("ONCHAIN_OPTIMAL_POOL_STAKE", {
      poolId: targetPool.poolId,
      poolName: targetPool.poolName,
      protocol: targetPool.protocol,
      apyBps: targetPool.apyBps,
      utilizationBps: targetPool.utilizationBps,
      amountStaked: stakeResult.amountStaked,
      supplyTxHash: stakeResult.supplyTxHash,
      rationale: selectionRationale,
    });

    monitor.pushEvent({
      type: "STAKE",
      poolId: targetPool.poolId,
      poolName: targetPool.poolName,
      message: `${stakeResult.detail} (${selectionRationale})`,
      txHash: stakeResult.supplyTxHash,
      etherscanUrl: stakeResult.etherscanUrl,
      hcsSequenceNumber: audit.txId,
      hcsHashscanUrl: audit.hashscanUrl,
    });

    const refreshedState = await monitor.scanNow("Post-stake live balance & monitor confirmation");

    res.json({
      stakeResult,
      selectionRationale,
      audit,
      state: refreshedState,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "On-chain stake failed",
    });
  }
});

/**
 * Executes a real on-chain withdraw() for a staked pool (or all staked pools).
 */
app.post("/api/stake/withdraw", async (req, res) => {
  try {
    if (!staker.isConfigured()) {
      res.status(400).json({
        error: "SEPOLIA_PRIVATE_KEY is required in agent/.env to withdraw on-chain.",
      });
      return;
    }

    const caller = parseCallerAddress(req.body?.callerAddress);
    const state = await monitor.scanNow("Pre-withdraw live staked position check", caller);
    const requestedPoolId = typeof req.body?.poolId === "string" ? req.body.poolId.trim() : "";

    const targets = requestedPoolId
      ? state.stakedPools.filter((s) => s.pool.poolId === requestedPoolId).map((s) => s.pool)
      : state.stakedPools.map((s) => s.pool);

    if (targets.length === 0) {
      res.status(400).json({
        error: requestedPoolId
          ? `No live staked position found in ${requestedPoolId}.`
          : "No active on-chain staked positions found to withdraw.",
      });
      return;
    }

    const activeCaller = caller || (state.discovery.callerAddress as Address | null);
    const results = [];
    for (const pool of targets) {
      const wRes = activeCaller
        ? await staker.rescueDelegatedCallerPosition(pool, activeCaller, "Emergency / User Exit")
        : await staker.withdrawFromPoolOnChain(pool, "Emergency / User Exit");
      const audit = wRes.withdrew
        ? await hedera.logAuditEvent("ONCHAIN_POOL_WITHDRAW", {
            poolId: pool.poolId,
            poolName: pool.poolName,
            amountWithdrawn: wRes.amountWithdrawn,
            withdrawTxHash: wRes.withdrawTxHash,
          })
        : null;

      if (wRes.withdrew) {
        monitor.pushEvent({
          type: "WITHDRAW",
          poolId: pool.poolId,
          poolName: pool.poolName,
          message: wRes.detail,
          txHash: wRes.withdrawTxHash,
          etherscanUrl: wRes.etherscanUrl,
          hcsSequenceNumber: audit?.txId,
          hcsHashscanUrl: audit?.hashscanUrl,
        });
      }
      results.push({ ...wRes, audit });
    }

    const refreshedState = await monitor.scanNow("Post-withdraw live balance verification");
    res.json({
      withdrawals: results,
      state: refreshedState,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "On-chain withdraw failed",
    });
  }
});

/**
 * Executes ParticleCS Bloxchain GuardController ALLOWED vs REJECTED proof live on Sepolia.
 */
app.post("/api/bloxchain/test", async (req, res) => {
  try {
    const mode = req.body?.mode === "REJECTED" ? "REJECTED" : "ALLOWED";
    const result = await bloxchain.testGuardrailOnChain(mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Guardrail test failed" });
  }
});

/**
 * x402-protected Live Risk & Optimal Pool Assessment endpoint on Hedera Testnet.
 */
app.post("/api/x402/protect", async (req, res) => {
  const paymentHeader = req.header("PAYMENT-SIGNATURE") || req.header("X-PAYMENT");
  const resourceUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;

  if (!paymentHeader) {
    const paymentRequired = x402Engine.getPaymentRequiredResponse(resourceUrl, X402_PRICE_TINYBAR);
    res.status(402).json(paymentRequired);
    return;
  }

  if (!x402Engine.isConfigured()) {
    res.status(503).json({
      error: "HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY are required for live x402 verification.",
    });
    return;
  }

  let txId: string;
  const settlementMode = "ONCHAIN_X402";
  try {
    const settled = await x402Engine.verifyAndSettleHeader(paymentHeader, X402_PRICE_TINYBAR);
    txId = settled.transactionId;
  } catch (err) {
    res.status(402).json({
      ...x402Engine.getPaymentRequiredResponse(resourceUrl, X402_PRICE_TINYBAR),
      error: err instanceof Error ? err.message : "x402 verification failed",
    });
    return;
  }

  const settledHbar = Number(X402_PRICE_TINYBAR) / 100_000_000;
  const rev = hedera.recordEconomicEvent({
    kind: "REVENUE_X402_FEE",
    amountHbar: settledHbar,
    description: `x402 live risk assessment settled (${settledHbar} HBAR on Hedera)`,
    txId,
  });
  const cost = hedera.recordEconomicEvent({
    kind: "COST_X402_ORACLE",
    amountHbar: 0.02,
    description: "Multi-protocol on-chain discovery & anomaly scan compute cost",
  });

  const scanState = await monitor.scanNow("x402-paid multi-protocol live assessment");
  const audit = await hedera.logAuditEvent("X402_LIVE_POOL_ASSESSMENT", {
    settlementMode,
    txId,
    discoveredPools: scanState.discovery.pools.length,
    bestPoolId: scanState.bestPool.snapshot?.poolId,
    stakedCount: scanState.stakedPools.length,
  });

  res.json({
    status: "PAID_AND_EXECUTED",
    settlementMode,
    txId,
    hashscanUrl: txId ? `https://hashscan.io/testnet/transaction/${txId}` : undefined,
    revenueEntry: rev,
    costEntry: cost,
    audit,
    bestPool: scanState.bestPool,
    stakedPools: scanState.stakedPools,
    evaluations: scanState.evaluations,
  });
});

app.post("/api/x402/auto-pay", async (req, res) => {
  if (!x402Engine.isConfigured()) {
    res.status(400).json({
      error: "HEDERA_PRIVATE_KEY is required in agent/.env to sign and settle live x402 payments on Hedera Testnet.",
    });
    return;
  }

  try {
    const resourceUrl = `${req.protocol}://${req.get("host")}/api/x402/protect`;
    const first = await fetch(resourceUrl, { method: "POST" });
    if (first.status !== 402) {
      res.status(500).json({ error: `Expected 402 challenge, got ${first.status}` });
      return;
    }

    const paymentRequired = await first.json();
    const { headers } = await x402Engine.createClientPaymentHeader(paymentRequired);

    const paidRes = await fetch(resourceUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({}),
    });

    const body = await paidRes.json();
    res.status(paidRes.status).json(body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Auto-pay failed" });
  }
});

app.get("/api/hedera/pnl", async (_req, res) => {
  const summary = await hedera.getProfitabilitySummary();
  res.json(summary);
});

async function syncPolicyFromEns() {
  const ensName = (process.env.AGENT_ENS_NAME || "").trim();
  if (!ensName) return;
  try {
    const resolved = await resolveAgentEnsOnSepolia(ensName, SEPOLIA_RPC_URL);
    if (resolved.resolvedLive) {
      const updates: { maxTvlDropPct?: number; windowMs?: number } = {};
      if (resolved.records.maxTvlDropPct && resolved.records.maxTvlDropPct > 0) {
        updates.maxTvlDropPct = resolved.records.maxTvlDropPct;
      }
      if (resolved.records.windowSec && resolved.records.windowSec > 0) {
        updates.windowMs = resolved.records.windowSec * 1000;
      }
      if (Object.keys(updates).length > 0) {
        detector.updatePolicy(updates);
        monitor.pushEvent({
          type: "SCAN",
          message: `Synced ENSv2 policy from ${resolved.ensName}: maxTvlDrop=${detector.getPolicy().maxTvlDropPct}%, window=${Math.round(detector.getPolicy().windowMs / 1000)}s`,
        });
      }
    }
  } catch {
    // non-fatal on startup
  }
}

app.listen(PORT, () => {
  console.log(`SentinelYield agent running on http://localhost:${PORT}`);
  void syncPolicyFromEns().finally(() => monitor.start(25_000));
});

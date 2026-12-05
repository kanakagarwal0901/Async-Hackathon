import cors from "cors";
import * as dotenv from "dotenv";
import express from "express";
import { Address, isAddress } from "viem";
import { PoolAnomalyDetector } from "./anomalyDetector.js";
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
const monitor = new PoolMonitorService(detector, staker, hedera);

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
    capabilities: {
      bloxchainOnChainReady: bloxchain.isConfigured(),
      hederaX402Ready: x402Engine.isConfigured(),
      realStakerReady: staker.isConfigured(),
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

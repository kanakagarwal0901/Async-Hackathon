import cors from "cors";
import * as dotenv from "dotenv";
import express from "express";
import { createPublicClient, formatUnits, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";
import { PoolAnomalyDetector, PoolSnapshot } from "./anomalyDetector.js";
import { BloxchainPoolExecutor } from "./bloxchainExecutor.js";
import { fetchBonzoTestnetMarkets } from "./bonzoService.js";
import { resolveAgentEnsOnSepolia } from "./ensService.js";
import { HederaAgentService } from "./hederaService.js";
import { HederaX402Engine } from "./x402Hedera.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT || 4020);
const SEPOLIA_RPC_URL =
  process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

const POOL_ABI = parseAbi([
  "function poolName() view returns (string)",
  "function apyBps() view returns (uint256)",
  "function availableLiquidity() view returns (uint256)",
  "function totalAssets() view returns (uint256)",
  "function utilizationBps() view returns (uint256)",
]);

const detector = new PoolAnomalyDetector({
  maxTvlDropPct: 50,
  windowMs: 10 * 60 * 1000,
});
const hedera = new HederaAgentService();
const x402Engine = new HederaX402Engine();
const bloxchain = new BloxchainPoolExecutor();

let managedCapitalUsdc = 10_000;
let lastSnapshots: PoolSnapshot[] = [
  {
    poolId: "sepolia-pool-a",
    poolName: "Aave-Style Safe Yield Pool (Pool A)",
    chain: "sepolia",
    address:
      process.env.YIELD_POOL_A_ADDRESS?.trim() || "0x0000000000000000000000000000000000000000",
    timestampMs: Date.now(),
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 3200,
    apyBps: 680,
    oraclePriceUsd: 1.0,
  },
  {
    poolId: "sepolia-pool-b",
    poolName: "High-Yield Variable Pool (Pool B)",
    chain: "sepolia",
    address:
      process.env.YIELD_POOL_B_ADDRESS?.trim() || "0x0000000000000000000000000000000000000000",
    timestampMs: Date.now(),
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 4500,
    apyBps: 1450,
    oraclePriceUsd: 1.0,
  },
];

async function refreshPoolsFromSepolia(): Promise<PoolSnapshot[]> {
  const poolA = process.env.YIELD_POOL_A_ADDRESS?.trim() as `0x${string}` | undefined;
  const poolB = process.env.YIELD_POOL_B_ADDRESS?.trim() as `0x${string}` | undefined;
  if (!poolA || !poolB) {
    return lastSnapshots.map((s) => ({ ...s, timestampMs: Date.now() }));
  }

  const client = createPublicClient({ chain: sepolia, transport: http(SEPOLIA_RPC_URL) });
  const entries: Array<{ id: string; address: `0x${string}` }> = [
    { id: "sepolia-pool-a", address: poolA },
    { id: "sepolia-pool-b", address: poolB },
  ];

  const results: PoolSnapshot[] = [];
  for (const item of entries) {
    try {
      const [poolName, apyBps, avail, total, util] = await Promise.all([
        client.readContract({ address: item.address, abi: POOL_ABI, functionName: "poolName" }),
        client.readContract({ address: item.address, abi: POOL_ABI, functionName: "apyBps" }),
        client.readContract({
          address: item.address,
          abi: POOL_ABI,
          functionName: "availableLiquidity",
        }),
        client.readContract({ address: item.address, abi: POOL_ABI, functionName: "totalAssets" }),
        client.readContract({
          address: item.address,
          abi: POOL_ABI,
          functionName: "utilizationBps",
        }),
      ]);

      results.push({
        poolId: item.id,
        poolName,
        chain: "sepolia",
        address: item.address,
        timestampMs: Date.now(),
        availableLiquidity: Number(formatUnits(avail, 6)),
        totalAssets: Number(formatUnits(total, 6)),
        utilizationBps: Number(util),
        apyBps: Number(apyBps),
        oraclePriceUsd: 1.0,
      });
    } catch {
      const existing = lastSnapshots.find((s) => s.poolId === item.id);
      if (existing) results.push({ ...existing, timestampMs: Date.now() });
    }
  }

  lastSnapshots = results;
  return results;
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "SentinelYield Agent",
    hederaAccountId: process.env.HEDERA_ACCOUNT_ID || "0.0.11073932",
    capabilities: {
      bloxchainOnChainReady: bloxchain.isConfigured(),
      hederaX402Ready: x402Engine.isConfigured(),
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

app.get("/api/pools/state", async (_req, res) => {
  const snapshots = await refreshPoolsFromSepolia();
  const evaluations = snapshots.map((s) => detector.evaluate(s));
  const recommendations = detector.recommendAllocations(
    snapshots,
    evaluations,
    managedCapitalUsdc
  );
  const [bonzo, governedPositions] = await Promise.all([
    fetchBonzoTestnetMarkets(),
    bloxchain.readGovernedPositions(),
  ]);

  res.json({
    managedCapitalUsdc,
    policy: detector.getPolicy(),
    snapshots,
    evaluations,
    recommendations,
    governedPositions,
    bonzoTestnet: bonzo,
  });
});

/**
 * Executes a real Bloxchain-governed capital allocation into Pool A & Pool B on Sepolia.
 */
app.post("/api/bloxchain/allocate", async (req, res) => {
  try {
    const capital = Math.max(100, Number(req.body?.capitalUsdc || managedCapitalUsdc));
    managedCapitalUsdc = capital;

    const snapshots = await refreshPoolsFromSepolia();
    const evaluations = snapshots.map((s) => detector.evaluate(s));
    const recommendations = detector.recommendAllocations(snapshots, evaluations, capital);

    const amountA = recommendations.find((r) => r.poolId === "sepolia-pool-a")?.targetAmount ?? 0;
    const amountB = recommendations.find((r) => r.poolId === "sepolia-pool-b")?.targetAmount ?? 0;

    let txDetails = null;
    if (bloxchain.isConfigured()) {
      txDetails = await bloxchain.allocateGovernedCapitalOnChain(amountA, amountB);
    }

    const audit = await hedera.logAuditEvent("BLOXCHAIN_POOL_ALLOCATION", {
      capital,
      amountA,
      amountB,
      txDetails,
    });

    res.json({
      onChain: bloxchain.isConfigured(),
      recommendations,
      txDetails,
      audit,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Allocation failed" });
  }
});

/**
 * Tests ParticleCS Bloxchain GuardController ALLOWED vs REJECTED execution live on Sepolia.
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
 * x402-protected Risk Assessment & Strategy Execution endpoint.
 * Returns HTTP 402 Payment Required (v2) when PAYMENT-SIGNATURE / X-PAYMENT is missing.
 * When present and HEDERA_PRIVATE_KEY is configured, verifies & settles via @x402/hedera.
 */
app.post("/api/x402/protect", async (req, res) => {
  const paymentHeader = req.header("PAYMENT-SIGNATURE") || req.header("X-PAYMENT");
  const resourceUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;

  if (!paymentHeader) {
    const paymentRequired = x402Engine.getPaymentRequiredResponse(resourceUrl, "1000000");
    res.status(402).json(paymentRequired);
    return;
  }

  let txId = typeof req.body?.txId === "string" ? req.body.txId : undefined;
  let settlementMode: "ONCHAIN_X402" | "DEMO_HEADER" = "DEMO_HEADER";

  if (x402Engine.isConfigured() && paymentHeader !== "demo") {
    try {
      const settled = await x402Engine.verifyAndSettleHeader(paymentHeader, "1000000");
      txId = settled.transactionId;
      settlementMode = "ONCHAIN_X402";
    } catch (err) {
      res.status(402).json({
        error: err instanceof Error ? err.message : "x402 verification failed",
        ...x402Engine.getPaymentRequiredResponse(resourceUrl, "1000000"),
      });
      return;
    }
  }

  const rev = hedera.recordEconomicEvent({
    kind: "REVENUE_X402_FEE",
    amountHbar: 0.25,
    description: `x402 protection fee settled (${settlementMode})`,
    txId,
  });
  const cost = hedera.recordEconomicEvent({
    kind: "COST_X402_ORACLE",
    amountHbar: 0.02,
    description: "x402 risk-oracle telemetry & inference cost",
  });

  const snapshots = await refreshPoolsFromSepolia();
  const evaluations = snapshots.map((s) => detector.evaluate(s));
  const recommendations = detector.recommendAllocations(
    snapshots,
    evaluations,
    managedCapitalUsdc
  );

  const audit = await hedera.logAuditEvent("PROTECTION_SCAN_COMPLETED", {
    managedCapitalUsdc,
    settlementMode,
    txId,
  });

  res.json({
    status: "PAID_AND_EXECUTED",
    settlementMode,
    txId,
    hashscanUrl: txId ? `https://hashscan.io/testnet/transaction/${txId}` : undefined,
    revenueEntry: rev,
    costEntry: cost,
    audit,
    evaluations,
    recommendations,
  });
});

/**
 * Convenience endpoint demonstrating autonomous agent-to-agent x402 payment:
 * hits /api/x402/protect -> handles 402 -> signs via ExactHederaScheme -> settles on Hedera Testnet.
 */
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

/**
 * Triggers a >=50% liquidity drain on Pool B (on-chain when SEPOLIA_PRIVATE_KEY is set,
 * or in-memory mirror otherwise), detects the anomaly, executes emergencyWithdraw(), and logs HCS.
 */
app.post("/api/simulate/drain", async (req, res) => {
  try {
    const poolId = String(req.body?.poolId || "sepolia-pool-b");
    const drainPct = Math.min(95, Math.max(10, Number(req.body?.drainPct || 60)));

    // Record current healthy baseline in sliding window before draining
    const preSnapshots = await refreshPoolsFromSepolia();
    preSnapshots.forEach((s) => detector.evaluate(s));

    let onChainResult = null;
    if (bloxchain.isConfigured() && poolId === "sepolia-pool-b") {
      onChainResult = await bloxchain.drainPoolBAndRescueOnChain(drainPct * 100);
      await refreshPoolsFromSepolia();
    } else {
      lastSnapshots = lastSnapshots.map((s) => {
        if (s.poolId !== poolId) return { ...s, timestampMs: Date.now() };
        const nextAvail = Number((s.availableLiquidity * (1 - drainPct / 100)).toFixed(2));
        return {
          ...s,
          timestampMs: Date.now(),
          availableLiquidity: nextAvail,
          totalAssets: nextAvail,
          utilizationBps: Math.min(9900, s.utilizationBps + 3500),
        };
      });
    }

    const evaluations = lastSnapshots.map((s) => detector.evaluate(s));
    const criticalPools = evaluations.filter((e) => e.shouldEmergencyWithdraw);
    const recommendations = detector.recommendAllocations(
      lastSnapshots,
      evaluations,
      managedCapitalUsdc
    );

    let audit = null;
    if (criticalPools.length > 0) {
      audit = await hedera.logAuditEvent("EMERGENCY_WITHDRAW_TRIGGERED", {
        onChainResult,
        triggeredPools: criticalPools.map((c) => ({
          poolId: c.poolId,
          tvlDropPct: c.tvlDropPct,
          reason: c.reason,
        })),
      });
    }

    res.json({
      simulatedDrainPct: drainPct,
      targetPoolId: poolId,
      onChainResult,
      criticalPools,
      evaluations,
      recommendations,
      audit,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Drain simulation failed" });
  }
});

app.get("/api/hedera/pnl", async (_req, res) => {
  const summary = await hedera.getProfitabilitySummary();
  res.json(summary);
});

app.listen(PORT, () => {
  console.log(`SentinelYield agent running on http://localhost:${PORT}`);
});

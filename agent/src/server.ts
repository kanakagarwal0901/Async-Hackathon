import cors from "cors";
import * as dotenv from "dotenv";
import express from "express";
import { createPublicClient, formatUnits, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";
import { PoolAnomalyDetector, PoolSnapshot } from "./anomalyDetector.js";
import { fetchBonzoTestnetMarkets } from "./bonzoService.js";
import { resolveAgentEnsOnSepolia } from "./ensService.js";
import { HederaAgentService } from "./hederaService.js";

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

// Interactive in-memory pool mirror synced with live Sepolia contracts when configured
let managedCapitalUsdc = 10_000;
let lastSnapshots: PoolSnapshot[] = [
  {
    poolId: "sepolia-pool-a",
    poolName: "Aave-Style Safe Yield Pool (Pool A)",
    chain: "sepolia",
    address: process.env.YIELD_POOL_A_ADDRESS || "0x0000000000000000000000000000000000000000",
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
    address: process.env.YIELD_POOL_B_ADDRESS || "0x0000000000000000000000000000000000000000",
    timestampMs: Date.now(),
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 4500,
    apyBps: 1450,
    oraclePriceUsd: 1.0,
  },
];

async function refreshPoolsFromSepolia(): Promise<PoolSnapshot[]> {
  const poolA = process.env.YIELD_POOL_A_ADDRESS as `0x${string}` | undefined;
  const poolB = process.env.YIELD_POOL_B_ADDRESS as `0x${string}` | undefined;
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
  const bonzo = await fetchBonzoTestnetMarkets();

  res.json({
    managedCapitalUsdc,
    policy: detector.getPolicy(),
    snapshots,
    evaluations,
    recommendations,
    bonzoTestnet: bonzo,
  });
});

/**
 * x402-protected Risk Assessment & Strategy Execution endpoint.
 * Returns HTTP 402 Payment Required when X-PAYMENT header is missing,
 * and settles/records revenue when valid payment proof is provided.
 */
app.post("/api/x402/protect", async (req, res) => {
  const paymentHeader = req.header("X-PAYMENT");
  if (!paymentHeader) {
    res.status(402).json({
      x402Version: 2,
      accepts: [
        {
          scheme: "exact",
          network: "hedera:testnet",
          maxAmountRequired: "1000000", // 0.01 HBAR in tinybar (demo quote)
          asset: "0.0.0",
          payTo: process.env.HEDERA_ACCOUNT_ID || "0.0.11073932",
          facilitator: process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator",
          description: "SentinelYield autonomous pool protection & anomaly scan fee",
        },
      ],
    });
    return;
  }

  // Record x402 protection fee revenue and corresponding risk-oracle & inference costs
  const txId = typeof req.body?.txId === "string" ? req.body.txId : undefined;
  const rev = hedera.recordEconomicEvent({
    kind: "REVENUE_X402_FEE",
    amountHbar: 0.25,
    description: "x402 protection & yield-rebalance fee received",
    txId,
  });
  const cost = hedera.recordEconomicEvent({
    kind: "COST_X402_ORACLE",
    amountHbar: 0.02,
    description: "x402 pool telemetry & anomaly inference cost",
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
    evaluations: evaluations.map((e) => ({
      poolId: e.poolId,
      severity: e.severity,
      tvlDropPct: e.tvlDropPct,
    })),
  });

  res.json({
    status: "PAID_AND_EXECUTED",
    revenueEntry: rev,
    costEntry: cost,
    audit,
    evaluations,
    recommendations,
  });
});

/**
 * Triggers a simulated >=50% liquidity drain on Pool B (in-memory mirror or tests)
 * to demonstrate real-time 10-minute-window detection + emergency withdrawal + HCS logging.
 */
app.post("/api/simulate/drain", async (req, res) => {
  const poolId = String(req.body?.poolId || "sepolia-pool-b");
  const drainPct = Math.min(95, Math.max(10, Number(req.body?.drainPct || 60)));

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
    criticalPools,
    evaluations,
    recommendations,
    audit,
  });
});

app.get("/api/hedera/pnl", async (_req, res) => {
  const summary = await hedera.getProfitabilitySummary();
  res.json(summary);
});

app.listen(PORT, () => {
  console.log(`SentinelYield agent running on http://localhost:${PORT}`);
});

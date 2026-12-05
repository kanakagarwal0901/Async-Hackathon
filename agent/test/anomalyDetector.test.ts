import test from "node:test";
import assert from "node:assert/strict";
import { PoolAnomalyDetector } from "../src/anomalyDetector.js";

test("detects >= 50% TVL drop within 10 minutes and excludes drained pool from allocations", () => {
  const detector = new PoolAnomalyDetector({ maxTvlDropPct: 50, windowMs: 10 * 60 * 1000 });
  const now = 1_700_000_000_000;

  // Baseline healthy pools
  const evalA1 = detector.evaluate({
    poolId: "pool-a",
    poolName: "Safe Yield Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000001",
    timestampMs: now,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 3000,
    apyBps: 680,
  });

  const evalB1 = detector.evaluate({
    poolId: "pool-b",
    poolName: "High-Yield Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000002",
    timestampMs: now,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 4500,
    apyBps: 1450,
  });

  assert.equal(evalA1.severity, "SAFE");
  assert.equal(evalB1.severity, "SAFE");

  // 4 minutes later, Pool B loses 60% of its available liquidity (20,000 -> 8,000)
  const snapA2 = {
    poolId: "pool-a",
    poolName: "Safe Yield Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000001",
    timestampMs: now + 4 * 60 * 1000,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 3000,
    apyBps: 680,
  };
  const snapB2 = {
    poolId: "pool-b",
    poolName: "High-Yield Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000002",
    timestampMs: now + 4 * 60 * 1000,
    availableLiquidity: 8_000,
    totalAssets: 8_000,
    utilizationBps: 4500,
    apyBps: 1450,
  };

  const evalA2 = detector.evaluate(snapA2);
  const evalB2 = detector.evaluate(snapB2);

  assert.equal(evalA2.shouldEmergencyWithdraw, false);
  assert.equal(evalB2.severity, "CRITICAL");
  assert.equal(evalB2.shouldEmergencyWithdraw, true);
  assert.equal(evalB2.tvlDropPct, 60);

  const recs = detector.recommendAllocations([snapA2, snapB2], [evalA2, evalB2], 10_000);
  const recA = recs.find((r) => r.poolId === "pool-a");
  const recB = recs.find((r) => r.poolId === "pool-b");

  assert.equal(recA?.targetWeightPct, 100);
  assert.equal(recB?.targetWeightPct, 0);
  assert.equal(recB?.targetAmount, 0);
});

test("selectBestPool picks highest risk-adjusted healthy pool while blocking utilization spikes and frozen pools", () => {
  const detector = new PoolAnomalyDetector();
  const now = 1_700_000_000_000;
  const snapshots = [
    {
      poolId: "compound-stressed",
      poolName: "Compound V3 cUSDCv3",
      protocol: "Compound V3",
      chain: "sepolia",
      address: "0x0000000000000000000000000000000000000001",
      stakeSupported: true,
      timestampMs: now,
      availableLiquidity: 100_000,
      totalAssets: 2_500_000,
      utilizationBps: 10116, // > 95% CRITICAL
      apyBps: 2994,
    },
    {
      poolId: "aave-frozen",
      poolName: "Aave V3 Frozen",
      protocol: "Aave V3",
      chain: "sepolia",
      address: "0x0000000000000000000000000000000000000002",
      stakeSupported: true,
      isFrozen: true,
      timestampMs: now,
      availableLiquidity: 500_000,
      totalAssets: 500_000,
      utilizationBps: 2000,
      apyBps: 1200,
    },
    {
      poolId: "aave-eurs",
      poolName: "Aave V3 EURS",
      protocol: "Aave V3",
      chain: "sepolia",
      address: "0x0000000000000000000000000000000000000003",
      stakeSupported: true,
      isActive: true,
      isFrozen: false,
      timestampMs: now,
      availableLiquidity: 8_800_000,
      totalAssets: 33_000_000,
      utilizationBps: 7400,
      apyBps: 225,
    },
  ];
  const evals = snapshots.map((s) => detector.evaluate(s));
  const best = detector.selectBestPool(snapshots, evals, { requireStakeable: true });
  assert.equal(best.snapshot?.poolId, "aave-eurs");
  assert.equal(evals[0].shouldEmergencyWithdraw, true);
  assert.equal(evals[1].shouldEmergencyWithdraw, true);
});

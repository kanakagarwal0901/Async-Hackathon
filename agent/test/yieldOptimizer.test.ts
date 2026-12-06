import assert from "node:assert/strict";
import test from "node:test";
import { PoolAnomalyDetector, PoolSnapshot } from "../src/anomalyDetector.js";
import { optimizePortfolioSplit } from "../src/yieldOptimizer.js";

test("optimizePortfolioSplit splits large deposit across two healthy pools when 100% single-pool dilution drops below pool 2 APY", () => {
  const detector = new PoolAnomalyDetector();
  const policy = detector.getPolicy();
  const now = Date.now();

  const poolA: PoolSnapshot = {
    poolId: "guarded-pool-a",
    poolName: "Aave-Style Safe Yield Pool",
    protocol: "GuardedYieldPool",
    symbol: "mUSDC",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000001",
    tokenAddress: "0x0000000000000000000000000000000000000010",
    decimals: 6,
    isActive: true,
    isFrozen: false,
    stakeSupported: true,
    timestampMs: now,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 0,
    apyBps: 680,
  };

  const poolB: PoolSnapshot = {
    poolId: "guarded-pool-b",
    poolName: "High-Yield Variable Pool",
    protocol: "GuardedYieldPool",
    symbol: "mUSDC",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000002",
    tokenAddress: "0x0000000000000000000000000000000000000010",
    decimals: 6,
    isActive: true,
    isFrozen: false,
    stakeSupported: true,
    timestampMs: now,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 0,
    apyBps: 1450,
  };

  const evals = [detector.evaluate(poolA), detector.evaluate(poolB)];

  // Large 25,000 mUSDC deposit dilutes Pool B heavily -> water-filling splits across Pool B and Pool A
  const plan = optimizePortfolioSplit({
    symbol: "mUSDC",
    totalAmount: 25_000,
    candidatePools: [poolA, poolB],
    evaluations: evals,
    policy,
  });

  assert.equal(plan.strategy, "MULTI_POOL_SPLIT");
  assert.equal(plan.allocations.length, 2);
  const sumAmt = plan.allocations.reduce((s, a) => s + a.amount, 0);
  assert.ok(Math.abs(sumAmt - 25_000) < 0.01);
  assert.ok(
    plan.totalEstimatedAnnualYield > plan.singleBestPoolAnnualYield,
    "Split annual profit must strictly beat putting 100% into highest nominal pool"
  );
});

test("optimizePortfolioSplit excludes CRITICAL (>92% utilized) pool cleanly", () => {
  const detector = new PoolAnomalyDetector();
  const policy = detector.getPolicy();
  const now = Date.now();

  const healthyPool: PoolSnapshot = {
    poolId: "pool-safe",
    poolName: "Safe Pool",
    protocol: "GuardedYieldPool",
    symbol: "mUSDC",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000001",
    decimals: 6,
    isActive: true,
    isFrozen: false,
    timestampMs: now,
    availableLiquidity: 20_000,
    totalAssets: 20_000,
    utilizationBps: 2000,
    apyBps: 680,
  };

  const stressedPool: PoolSnapshot = {
    ...healthyPool,
    poolId: "pool-full",
    poolName: "Overloaded Pool",
    utilizationBps: 9800,
    apyBps: 2500,
  };

  const evals = [detector.evaluate(healthyPool), detector.evaluate(stressedPool)];
  const plan = optimizePortfolioSplit({
    symbol: "mUSDC",
    totalAmount: 5_000,
    candidatePools: [healthyPool, stressedPool],
    evaluations: evals,
    policy,
  });

  assert.equal(plan.allocations.length, 1);
  assert.equal(plan.allocations[0].poolId, "pool-safe");
});

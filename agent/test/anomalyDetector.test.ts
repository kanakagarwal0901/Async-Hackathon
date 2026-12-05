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

test("Tier 1 Fast Velocity Guard triggers 50% partial exit if util < 85% and 100% exit if util >= 85% within 2m or 10 blocks", () => {
  const detector = new PoolAnomalyDetector();
  const now = 1_700_000_000_000;

  // Baseline at block 1000
  detector.evaluate({
    poolId: "vel-partial",
    poolName: "Velocity Pool Low Util",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000011",
    timestampMs: now,
    blockNumber: 1000,
    availableLiquidity: 100_000,
    totalAssets: 100_000,
    utilizationBps: 4000,
    apyBps: 500,
  });

  // 18% drop within 90 seconds (and 7 blocks), utilization 60% (< 85%) -> withdraw 50%
  const evPartial = detector.evaluate({
    poolId: "vel-partial",
    poolName: "Velocity Pool Low Util",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000011",
    timestampMs: now + 90_000,
    blockNumber: 1007,
    availableLiquidity: 82_000,
    totalAssets: 82_000,
    utilizationBps: 6000,
    apyBps: 500,
  });
  assert.equal(evPartial.shouldEmergencyWithdraw, true);
  assert.equal(evPartial.withdrawPct, 50);
  assert.equal(evPartial.blacklisted, false);
  assert.ok(evPartial.triggeredGuards.includes("TIER_1_FAST_VELOCITY"));

  // Pool with utilization >= 85% -> full 100% immediate withdraw
  detector.evaluate({
    poolId: "vel-full",
    poolName: "Velocity Pool High Util",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000012",
    timestampMs: now,
    blockNumber: 1000,
    availableLiquidity: 100_000,
    totalAssets: 100_000,
    utilizationBps: 8600,
    apyBps: 700,
  });
  const evFull = detector.evaluate({
    poolId: "vel-full",
    poolName: "Velocity Pool High Util",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000012",
    timestampMs: now + 60_000,
    blockNumber: 1005,
    availableLiquidity: 84_000,
    totalAssets: 84_000,
    utilizationBps: 8700,
    apyBps: 700,
  });
  assert.equal(evFull.withdrawPct, 100);
  assert.ok(evFull.triggeredGuards.includes("TIER_1_FAST_VELOCITY"));
});

test("Tier 2 Sustained Drain Guard (>=30% in 10m) blacklists pool and excludes future selection", () => {
  const detector = new PoolAnomalyDetector();
  const now = 1_700_000_000_000;

  detector.evaluate({
    poolId: "pool-t2",
    poolName: "Slow Drain Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000021",
    stakeSupported: true,
    timestampMs: now,
    availableLiquidity: 100_000,
    totalAssets: 100_000,
    utilizationBps: 5000,
    apyBps: 900,
  });

  // 6 minutes later (outside 2m Tier 1 window, inside 10m Tier 2 window): drops 35%
  const evT2 = detector.evaluate({
    poolId: "pool-t2",
    poolName: "Slow Drain Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000021",
    stakeSupported: true,
    timestampMs: now + 6 * 60 * 1000,
    availableLiquidity: 65_000,
    totalAssets: 65_000,
    utilizationBps: 6000,
    apyBps: 900,
  });
  assert.equal(evT2.shouldEmergencyWithdraw, true);
  assert.equal(evT2.withdrawPct, 100);
  assert.equal(evT2.blacklisted, true);
  assert.ok(evT2.triggeredGuards.includes("TIER_2_SUSTAINED_DRAIN"));
  assert.equal(detector.isBlacklisted("pool-t2"), true);

  // Even if liquidity recovers later, blacklisted pool stays excluded from selectBestPool
  const recoveredSnap = {
    poolId: "pool-t2",
    poolName: "Slow Drain Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000021",
    stakeSupported: true,
    timestampMs: now + 20 * 60 * 1000,
    availableLiquidity: 100_000,
    totalAssets: 100_000,
    utilizationBps: 5000,
    apyBps: 900,
  };
  const evAfter = detector.evaluate(recoveredSnap);
  assert.ok(evAfter.triggeredGuards.includes("BLACKLISTED"));
  const best = detector.selectBestPool([recoveredSnap], [evAfter], { requireStakeable: true });
  assert.equal(best.snapshot, null);
});

test("Guard 4 (>92% util OR >35% cash drop in 5m) and Guard 5 (>5% oracle/share deviation) trigger 100% exit", () => {
  const detector = new PoolAnomalyDetector();
  const now = 1_700_000_000_000;

  // Guard 4a: Utilization jumps > 92% (even with 0% TVL drop)
  const evUtil = detector.evaluate({
    poolId: "guard4-util",
    poolName: "Utilization Crunch Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000041",
    timestampMs: now,
    availableLiquidity: 7_500,
    totalAssets: 100_000,
    utilizationBps: 9250,
    apyBps: 1800,
  });
  assert.equal(evUtil.shouldEmergencyWithdraw, true);
  assert.equal(evUtil.withdrawPct, 100);
  assert.ok(evUtil.triggeredGuards.includes("GUARD_4_LIQUIDITY_CRUNCH"));

  // Guard 4b: Borrowers drain > 35% of idle cash within 4m while nominal totalAssets stays unchanged
  detector.evaluate({
    poolId: "guard4-cash",
    poolName: "Kelp/Aave Contagion Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000042",
    timestampMs: now,
    availableLiquidity: 50_000,
    totalAssets: 100_000,
    utilizationBps: 5000,
    apyBps: 600,
  });
  const evCash = detector.evaluate({
    poolId: "guard4-cash",
    poolName: "Kelp/Aave Contagion Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000042",
    timestampMs: now + 4 * 60 * 1000,
    availableLiquidity: 30_000, // 40% cash drop, totalAssets still 100_000
    totalAssets: 100_000,
    utilizationBps: 7000,
    apyBps: 600,
  });
  assert.equal(evCash.shouldEmergencyWithdraw, true);
  assert.equal(evCash.withdrawPct, 100);
  assert.ok(evCash.triggeredGuards.includes("GUARD_4_LIQUIDITY_CRUNCH"));

  // Guard 5: Oracle / Share-price deviates > 5% from reference feed
  const evOracle = detector.evaluate({
    poolId: "guard5-oracle",
    poolName: "Mispriced Collateral Pool",
    chain: "sepolia",
    address: "0x0000000000000000000000000000000000000051",
    timestampMs: now,
    availableLiquidity: 100_000,
    totalAssets: 100_000,
    utilizationBps: 4000,
    apyBps: 800,
    oraclePriceUsd: 1.07,
    referenceFeedPriceUsd: 1.0, // +7% deviation (> 5%)
  });
  assert.equal(evOracle.shouldEmergencyWithdraw, true);
  assert.equal(evOracle.withdrawPct, 100);
  assert.equal(evOracle.blacklisted, true);
  assert.ok(evOracle.triggeredGuards.includes("GUARD_5_ORACLE_DEVIATION"));
});

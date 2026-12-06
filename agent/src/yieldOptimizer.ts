import { AnomalyEvaluation, PoolSnapshot, RiskPolicy } from "./anomalyDetector.js";

export interface SplitAllocation {
  poolId: string;
  poolName: string;
  protocol: string;
  poolKind: "AAVE_V3" | "GUARDED_SHARE";
  address: string;
  shareKey: string;
  amount: number;
  sharePct: number;
  preDepositApyBps: number;
  projectedPostDepositApyBps: number;
  estimatedAnnualYield: number;
  utilizationAfterBps: number;
  reason: string;
}

export interface PortfolioSplitPlan {
  symbol: string;
  totalAmount: number;
  strategy: "MULTI_POOL_SPLIT" | "SINGLE_POOL_OPTIMAL" | "HOLD_IN_SAFE_STANDBY";
  allocations: SplitAllocation[];
  blendedApyBps: number;
  totalEstimatedAnnualYield: number;
  singleBestPoolName: string | null;
  singleBestPoolAnnualYield: number;
  optimizationGainYield: number;
  summary: string;
}

/**
 * Projects post-deposit annual APY (in bps) after accounting for TVL/utilization dilution
 * so supplying large capital to a smaller pool properly diminishes marginal APY.
 */
export function projectPostDepositApyBps(pool: PoolSnapshot, addedAmount: number): number {
  if (addedAmount <= 0) return pool.apyBps;
  const currentTvl = Math.max(pool.totalAssets, pool.availableLiquidity, 1);
  const dilutionRatio = currentTvl / (currentTvl + addedAmount);

  // If pool carries lending debt (utilization > 0), supply addition reduces utilization U' = D / (S + dS)
  // and lowers lending rate super-linearly (~U^1.35 below kink).
  if (pool.utilizationBps > 0) {
    return pool.apyBps * Math.pow(dilutionRatio, 1.35);
  }
  // Share-based reserve yield pools distribute yield across (S + dS) total shares
  return pool.apyBps * dilutionRatio;
}

export function projectUtilizationAfterBps(pool: PoolSnapshot, addedAmount: number): number {
  const totalBefore = Math.max(pool.totalAssets, pool.availableLiquidity, 1);
  const borrowed = totalBefore * (pool.utilizationBps / 10_000);
  const totalAfter = totalBefore + Math.max(0, addedAmount);
  return Math.min(10_000, Math.round((borrowed / totalAfter) * 10_000));
}

/**
 * Calculates the profit-maximizing capital split across all healthy candidate pools
 * for a given deposit amount using marginal-yield water-filling optimization (100 slices).
 */
export function optimizePortfolioSplit(params: {
  symbol: string;
  totalAmount: number;
  candidatePools: PoolSnapshot[];
  evaluations: AnomalyEvaluation[];
  policy: RiskPolicy;
}): PortfolioSplitPlan {
  const { symbol, totalAmount, candidatePools, evaluations, policy } = params;
  const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));

  const healthyPools = candidatePools.filter((p) => {
    const ev = evalMap.get(p.poolId);
    return (
      p.isActive !== false &&
      !p.isFrozen &&
      p.availableLiquidity > 0 &&
      p.utilizationBps <= policy.maxUtilizationBps &&
      !ev?.shouldEmergencyWithdraw &&
      !ev?.blacklisted
    );
  });

  if (healthyPools.length === 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) {
    const blockedReason =
      candidatePools[0] && evalMap.get(candidatePools[0].poolId)?.reason
        ? evalMap.get(candidatePools[0].poolId)!.reason
        : `No healthy open pools for ${symbol} pass safety guardrails`;
    return {
      symbol,
      totalAmount: Math.max(0, totalAmount),
      strategy: "HOLD_IN_SAFE_STANDBY",
      allocations: [],
      blendedApyBps: 0,
      totalEstimatedAnnualYield: 0,
      singleBestPoolName: null,
      singleBestPoolAnnualYield: 0,
      optimizationGainYield: 0,
      summary: `${blockedReason}. Funds remain protected in Safe Vault Standby until a healthy pool opens.`,
    };
  }

  // Greedy convex marginal-yield water-filling across S = 100 discrete slices
  const slices = 100;
  const sliceSize = totalAmount / slices;
  const allocatedMap = new Map<string, number>();
  for (const p of healthyPools) allocatedMap.set(p.poolId, 0);

  const annualReturnFor = (pool: PoolSnapshot, x: number): number =>
    (x * projectPostDepositApyBps(pool, x)) / 10_000;

  for (let step = 0; step < slices; step++) {
    let bestPool: PoolSnapshot | null = null;
    let bestMarginalProfit = -Infinity;

    for (const pool of healthyPools) {
      const x = allocatedMap.get(pool.poolId) ?? 0;
      const marginalProfit = annualReturnFor(pool, x + sliceSize) - annualReturnFor(pool, x);
      const utilPenalty =
        pool.utilizationBps > policy.fastVelocityUtilThresholdBps
          ? ((pool.utilizationBps - policy.fastVelocityUtilThresholdBps) / 10_000) * sliceSize * 0.02
          : 0;
      const score = marginalProfit - utilPenalty;
      if (score > bestMarginalProfit) {
        bestMarginalProfit = score;
        bestPool = pool;
      }
    }

    if (bestPool) {
      allocatedMap.set(bestPool.poolId, (allocatedMap.get(bestPool.poolId) ?? 0) + sliceSize);
    }
  }

  // Round cleanly while ensuring total matches exact totalAmount
  const nonZeroEntries = healthyPools
    .map((pool) => ({ pool, rawAmount: allocatedMap.get(pool.poolId) ?? 0 }))
    .filter((item) => item.rawAmount > totalAmount * 0.005)
    .sort((a, b) => b.rawAmount - a.rawAmount);

  const rawSum = nonZeroEntries.reduce((s, item) => s + item.rawAmount, 0) || totalAmount;
  let runningAllocated = 0;

  const allocations: SplitAllocation[] = nonZeroEntries.map((item, idx) => {
    const pool = item.pool;
    const isLast = idx === nonZeroEntries.length - 1;
    const decimals = Math.min(pool.decimals ?? 6, 8);
    const factor = 10 ** decimals;
    const amt = isLast
      ? Math.max(0, totalAmount - runningAllocated)
      : Math.floor(((item.rawAmount / rawSum) * totalAmount) * factor) / factor;
    runningAllocated += amt;

    const sharePct = totalAmount > 0 ? Number(((amt / totalAmount) * 100).toFixed(1)) : 0;
    const projectedApy = Number(projectPostDepositApyBps(pool, amt).toFixed(2));
    const estYield = (amt * projectedApy) / 10_000;
    const poolKind: "AAVE_V3" | "GUARDED_SHARE" =
      pool.protocol === "GuardedYieldPool" ? "GUARDED_SHARE" : "AAVE_V3";
    const shareKey = poolKind === "AAVE_V3" ? (pool.aTokenAddress || pool.tokenAddress || pool.address) : pool.address;

    return {
      poolId: pool.poolId,
      poolName: pool.poolName,
      protocol: pool.protocol ?? "Protocol",
      poolKind,
      address: pool.address,
      shareKey,
      amount: amt,
      sharePct,
      preDepositApyBps: pool.apyBps,
      projectedPostDepositApyBps: Math.round(projectedApy),
      estimatedAnnualYield: estYield,
      utilizationAfterBps: projectUtilizationAfterBps(pool, amt),
      reason: `Projected post-deposit ${(projectedApy / 100).toFixed(2)}% APY (pre: ${(pool.apyBps / 100).toFixed(2)}%)`,
    };
  });

  const totalEstimatedAnnualYield = allocations.reduce((s, a) => s + a.estimatedAnnualYield, 0);
  const blendedApyBps =
    totalAmount > 0 ? Math.round((totalEstimatedAnnualYield / totalAmount) * 10_000) : 0;

  // Compare against naive 100% allocation to highest nominal-APY single pool
  const bestNominalPool = [...healthyPools].sort((a, b) => b.apyBps - a.apyBps)[0];
  const singleBestPoolAnnualYield = bestNominalPool
    ? annualReturnFor(bestNominalPool, totalAmount)
    : 0;
  const optimizationGainYield = Math.max(0, totalEstimatedAnnualYield - singleBestPoolAnnualYield);

  const strategy: PortfolioSplitPlan["strategy"] =
    allocations.length > 1 ? "MULTI_POOL_SPLIT" : "SINGLE_POOL_OPTIMAL";

  const breakdownText = allocations
    .map((a) => `${a.sharePct}% -> ${a.poolName} (${(a.projectedPostDepositApyBps / 100).toFixed(2)}% net APY)`)
    .join(" + ");

  const summary =
    strategy === "MULTI_POOL_SPLIT"
      ? `AI split ${totalAmount} ${symbol} across ${allocations.length} pools to prevent yield dilution & maximize profit: ${breakdownText}. Extra annual profit vs single pool: +${optimizationGainYield.toFixed(4)} ${symbol}/yr.`
      : `AI checked ${candidatePools.length} pool${candidatePools.length === 1 ? "" : "s"} for ${symbol}; ${allocations[0].poolName} captures maximum safe net yield (${(blendedApyBps / 100).toFixed(2)}% APY).`;

  return {
    symbol,
    totalAmount,
    strategy,
    allocations,
    blendedApyBps,
    totalEstimatedAnnualYield,
    singleBestPoolName: bestNominalPool?.poolName ?? null,
    singleBestPoolAnnualYield,
    optimizationGainYield,
    summary,
  };
}

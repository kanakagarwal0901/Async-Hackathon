export interface PoolSnapshot {
  poolId: string;
  poolName: string;
  protocol?: string;
  symbol?: string;
  chain: string;
  address: string;
  tokenAddress?: string;
  aTokenAddress?: string;
  decimals?: number;
  isActive?: boolean;
  isFrozen?: boolean;
  stakeSupported?: boolean;
  stakerAddress?: string | null;
  userStaked?: number;
  directStaked?: number;
  autopilotDeployed?: number;
  autopilotStandby?: number;
  walletBalance?: number;
  timestampMs: number;
  blockNumber?: number;
  availableLiquidity: number; // idle liquid cash in human token units
  totalAssets: number; // total supplied / pool TVL in human token units
  utilizationBps: number; // 0 - 10000+
  apyBps: number; // e.g. 225 = 2.25%
  oraclePriceUsd?: number; // protocol oracle price in USD
  referenceFeedPriceUsd?: number; // Chainlink / external reference feed price in USD
  sharePrice?: number; // vault share price / reserve liquidity index
}

export interface RiskPolicy {
  // Tier 1: Fast Velocity Guard (>= 15% drop in 2m or 10 blocks -> 50% if util < 85%, else 100%)
  fastVelocityDropPct: number;
  fastVelocityWindowMs: number;
  fastVelocityMaxBlocks: number;
  fastVelocityUtilThresholdBps: number;
  // Tier 2: Sustained Drain Guard (>= 30% drop in 10m -> 100% exit + blacklist pool)
  sustainedDrainDropPct: number;
  // Tier 3: Hard Catastrophe Threshold (>= 50% drop in 10m -> 100% exit + blacklist + HCS critical alert)
  maxTvlDropPct: number;
  windowMs: number;
  // Guard 4: Liquidity Crunch / Utilization Spike (> 92% utilization OR > 35% cash drop in 5m -> 100% exit)
  maxUtilizationBps: number;
  cashCrunchDropPct: number;
  cashCrunchWindowMs: number;
  // Guard 5: Oracle / Share-Price Deviation (> 5% deviation from reference / window -> 100% exit)
  maxOracleDeviationPct: number;
}

export type AnomalySeverity = "SAFE" | "WARNING" | "CRITICAL";

export type TriggeredGuardId =
  | "TIER_1_FAST_VELOCITY"
  | "TIER_2_SUSTAINED_DRAIN"
  | "TIER_3_HARD_CATASTROPHE"
  | "GUARD_4_LIQUIDITY_CRUNCH"
  | "GUARD_5_ORACLE_DEVIATION"
  | "RESERVE_FROZEN_OR_INACTIVE"
  | "BLACKLISTED";

export interface AnomalyEvaluation {
  poolId: string;
  severity: AnomalySeverity;
  shouldEmergencyWithdraw: boolean;
  withdrawPct: 0 | 50 | 100;
  shouldBlacklist: boolean;
  blacklisted: boolean;
  hcsAlertLevel: "NONE" | "WARNING" | "CRITICAL";
  triggeredGuards: TriggeredGuardId[];
  reason: string;
  peakTvlInWindow: number;
  currentTvl: number;
  tvlDropPct: number;
  tvlDropPct2m: number;
  cashDropPct5m: number;
  oracleDeviationPct: number;
  utilizationBps: number;
  riskAdjustedScore: number;
}

export interface AllocationRecommendation {
  poolId: string;
  poolName: string;
  targetWeightPct: number;
  targetAmount: number;
  rationale: string;
}

export const DEFAULT_RISK_POLICY: RiskPolicy = {
  fastVelocityDropPct: 15,
  fastVelocityWindowMs: 2 * 60 * 1000,
  fastVelocityMaxBlocks: 10,
  fastVelocityUtilThresholdBps: 8500,
  sustainedDrainDropPct: 30,
  maxTvlDropPct: 50,
  windowMs: 10 * 60 * 1000,
  maxUtilizationBps: 9200,
  cashCrunchDropPct: 35,
  cashCrunchWindowMs: 5 * 60 * 1000,
  maxOracleDeviationPct: 5,
};

function calcDropPct(peak: number, current: number): number {
  if (peak <= 0 || current >= peak) return 0;
  return ((peak - current) / peak) * 100;
}

/**
 * Multi-tier sliding-window liquidity, velocity, utilization & oracle anomaly detector.
 */
export class PoolAnomalyDetector {
  private history = new Map<string, PoolSnapshot[]>();
  private blacklistedPools = new Map<string, { reason: string; timestampMs: number }>();
  private policy: RiskPolicy;

  constructor(policy: Partial<RiskPolicy> = {}) {
    this.policy = { ...DEFAULT_RISK_POLICY, ...policy };
  }

  public getPolicy(): RiskPolicy {
    return { ...this.policy };
  }

  public updatePolicy(next: Partial<RiskPolicy>): RiskPolicy {
    this.policy = { ...this.policy, ...next };
    return this.getPolicy();
  }

  public isBlacklisted(poolId: string): boolean {
    return this.blacklistedPools.has(poolId);
  }

  public getBlacklistedPools(): Array<{ poolId: string; reason: string; timestampMs: number }> {
    return Array.from(this.blacklistedPools.entries()).map(([poolId, info]) => ({
      poolId,
      ...info,
    }));
  }

  public unblacklistPool(poolId: string): boolean {
    return this.blacklistedPools.delete(poolId);
  }

  public resetPoolTelemetry(poolId: string): void {
    this.history.delete(poolId);
    this.blacklistedPools.delete(poolId);
  }

  /**
   * Record a new snapshot and evaluate all 5 defense tiers against the pool's history.
   */
  public evaluate(snapshot: PoolSnapshot): AnomalyEvaluation {
    const retentionMs = Math.max(
      this.policy.windowMs,
      this.policy.fastVelocityWindowMs,
      this.policy.cashCrunchWindowMs
    );
    const windowStart = snapshot.timestampMs - retentionMs;
    const prev = this.history.get(snapshot.poolId) ?? [];
    const pruned = [...prev.filter((s) => s.timestampMs >= windowStart), snapshot];
    this.history.set(snapshot.poolId, pruned);

    const getTvl = (s: PoolSnapshot) => (s.totalAssets > 0 ? s.totalAssets : s.availableLiquidity);
    const currentTvl = getTvl(snapshot);
    const currentCash = snapshot.availableLiquidity;

    // 10-minute window peak TVL & cash
    const samples10m = pruned.filter((s) => s.timestampMs >= snapshot.timestampMs - this.policy.windowMs);
    const peakTvl10m = samples10m.reduce((m, s) => Math.max(m, getTvl(s)), currentTvl);
    const peakCash10m = samples10m.reduce((m, s) => Math.max(m, s.availableLiquidity), currentCash);
    const tvlDropPct10m = Math.max(
      calcDropPct(peakTvl10m, currentTvl),
      calcDropPct(peakCash10m, currentCash)
    );

    // 2-minute OR 10-block fast velocity window
    const samples2m = pruned.filter((s) => {
      const withinTime = s.timestampMs >= snapshot.timestampMs - this.policy.fastVelocityWindowMs;
      const withinBlocks =
        typeof snapshot.blockNumber === "number" &&
        typeof s.blockNumber === "number" &&
        snapshot.blockNumber >= s.blockNumber &&
        snapshot.blockNumber - s.blockNumber <= this.policy.fastVelocityMaxBlocks;
      return withinTime || withinBlocks;
    });
    const peakTvl2m = samples2m.reduce((m, s) => Math.max(m, getTvl(s)), currentTvl);
    const peakCash2m = samples2m.reduce((m, s) => Math.max(m, s.availableLiquidity), currentCash);
    const tvlDropPct2m = Math.max(
      calcDropPct(peakTvl2m, currentTvl),
      calcDropPct(peakCash2m, currentCash)
    );

    // 5-minute available cash crunch window (catches idle cash drain while nominal totalAssets stays flat)
    const samples5m = pruned.filter(
      (s) => s.timestampMs >= snapshot.timestampMs - this.policy.cashCrunchWindowMs
    );
    const peakCash5m = samples5m.reduce(
      (m, s) => Math.max(m, s.availableLiquidity),
      currentCash
    );
    const cashDropPct5m = calcDropPct(peakCash5m, currentCash);

    // Guard 5: Oracle / Share-Price deviation checks (> 5%)
    let oracleDeviationPct = 0;
    if (
      typeof snapshot.oraclePriceUsd === "number" &&
      snapshot.oraclePriceUsd > 0 &&
      typeof snapshot.referenceFeedPriceUsd === "number" &&
      snapshot.referenceFeedPriceUsd > 0
    ) {
      oracleDeviationPct = Math.max(
        oracleDeviationPct,
        (Math.abs(snapshot.oraclePriceUsd - snapshot.referenceFeedPriceUsd) /
          snapshot.referenceFeedPriceUsd) *
          100
      );
    }
    const oracleWindow = pruned
      .map((p) => p.oraclePriceUsd)
      .filter((p): p is number => typeof p === "number" && p > 0);
    if (oracleWindow.length >= 2 && snapshot.oraclePriceUsd && snapshot.oraclePriceUsd > 0) {
      const refOracle = oracleWindow[0];
      oracleDeviationPct = Math.max(
        oracleDeviationPct,
        (Math.abs(snapshot.oraclePriceUsd - refOracle) / refOracle) * 100
      );
    }
    const shareWindow = pruned
      .map((p) => p.sharePrice)
      .filter((p): p is number => typeof p === "number" && p > 0);
    if (shareWindow.length >= 2 && snapshot.sharePrice && snapshot.sharePrice > 0) {
      const refShare = shareWindow[0];
      oracleDeviationPct = Math.max(
        oracleDeviationPct,
        (Math.abs(snapshot.sharePrice - refShare) / refShare) * 100
      );
    }

    let severity: AnomalySeverity = "SAFE";
    let shouldEmergencyWithdraw = false;
    let withdrawPct: 0 | 50 | 100 = 0;
    let shouldBlacklist = false;
    let hcsAlertLevel: "NONE" | "WARNING" | "CRITICAL" = "NONE";
    const triggeredGuards: TriggeredGuardId[] = [];
    const reasons: string[] = [];

    // Pre-existing blacklist
    const existingBlacklist = this.blacklistedPools.get(snapshot.poolId);
    if (existingBlacklist) {
      triggeredGuards.push("BLACKLISTED");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      shouldBlacklist = true;
      hcsAlertLevel = "CRITICAL";
      reasons.push(`Pool blacklisted (${existingBlacklist.reason})`);
    }

    // Tier 3: Hard Catastrophe Threshold (>= 50% TVL drop in 10m)
    if (tvlDropPct10m >= this.policy.maxTvlDropPct) {
      triggeredGuards.push("TIER_3_HARD_CATASTROPHE");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      shouldBlacklist = true;
      hcsAlertLevel = "CRITICAL";
      reasons.push(
        `Tier 3 Catastrophe: TVL dropped ${tvlDropPct10m.toFixed(1)}% in ${Math.round(this.policy.windowMs / 60000)}m (>= ${this.policy.maxTvlDropPct}%)`
      );
    } else if (tvlDropPct10m >= this.policy.sustainedDrainDropPct) {
      // Tier 2: Sustained Drain Guard (>= 30% TVL drop in 10m)
      triggeredGuards.push("TIER_2_SUSTAINED_DRAIN");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      shouldBlacklist = true;
      hcsAlertLevel = "CRITICAL";
      reasons.push(
        `Tier 2 Sustained Drain: TVL dropped ${tvlDropPct10m.toFixed(1)}% in ${Math.round(this.policy.windowMs / 60000)}m (>= ${this.policy.sustainedDrainDropPct}%, blacklisting pool)`
      );
    }

    // Tier 1: Fast Velocity Guard (>= 15% TVL drop in 2m or 10 blocks)
    if (tvlDropPct2m >= this.policy.fastVelocityDropPct) {
      triggeredGuards.push("TIER_1_FAST_VELOCITY");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      const partialOnly =
        snapshot.utilizationBps < this.policy.fastVelocityUtilThresholdBps && withdrawPct < 100;
      withdrawPct = partialOnly ? 50 : 100;
      if (hcsAlertLevel === "NONE") hcsAlertLevel = withdrawPct === 100 ? "CRITICAL" : "WARNING";
      reasons.push(
        `Tier 1 Fast Velocity: dropped ${tvlDropPct2m.toFixed(1)}% in <=2m/10 blocks (withdraw ${withdrawPct}%)`
      );
    }

    // Guard 4: Liquidity Crunch / Utilization Spike (> 92% util OR > 35% cash drop in 5m)
    if (snapshot.utilizationBps > this.policy.maxUtilizationBps) {
      triggeredGuards.push("GUARD_4_LIQUIDITY_CRUNCH");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      hcsAlertLevel = "CRITICAL";
      reasons.push(
        `Guard 4 Liquidity Crunch: utilization ${(snapshot.utilizationBps / 100).toFixed(1)}% > ${(this.policy.maxUtilizationBps / 100).toFixed(1)}%`
      );
    } else if (cashDropPct5m > this.policy.cashCrunchDropPct) {
      triggeredGuards.push("GUARD_4_LIQUIDITY_CRUNCH");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      hcsAlertLevel = "CRITICAL";
      reasons.push(
        `Guard 4 Cash Drain: available liquidity dropped ${cashDropPct5m.toFixed(1)}% in 5m (> ${this.policy.cashCrunchDropPct}%)`
      );
    }

    // Guard 5: Oracle / Share-Price Deviation (> 5%)
    if (oracleDeviationPct > this.policy.maxOracleDeviationPct) {
      triggeredGuards.push("GUARD_5_ORACLE_DEVIATION");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      shouldBlacklist = true;
      hcsAlertLevel = "CRITICAL";
      reasons.push(
        `Guard 5 Oracle/Share Deviation: ${oracleDeviationPct.toFixed(2)}% > ${this.policy.maxOracleDeviationPct}%`
      );
    }

    if (snapshot.isFrozen === true || snapshot.isActive === false) {
      triggeredGuards.push("RESERVE_FROZEN_OR_INACTIVE");
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      withdrawPct = 100;
      hcsAlertLevel = "CRITICAL";
      reasons.push(snapshot.isFrozen ? "Reserve frozen on-chain" : "Reserve inactive on-chain");
    }

    // Early advisory warning if mild outflow before any tier breach
    if (
      triggeredGuards.length === 0 &&
      (tvlDropPct10m >= 10 || snapshot.utilizationBps >= 8500)
    ) {
      severity = "WARNING";
      reasons.push(
        tvlDropPct10m >= 10
          ? `Early outflow watch (${tvlDropPct10m.toFixed(1)}% in 10m)`
          : `Elevated utilization ${(snapshot.utilizationBps / 100).toFixed(1)}%`
      );
    }

    if (shouldBlacklist && !existingBlacklist) {
      this.blacklistedPools.set(snapshot.poolId, {
        reason: reasons[0] || "Security anomaly blacklist",
        timestampMs: snapshot.timestampMs,
      });
    }

    const utilPenalty = snapshot.utilizationBps > 8000 ? (snapshot.utilizationBps - 8000) / 100 : 0;
    const dropPenalty = Math.max(tvlDropPct10m, cashDropPct5m) * 0.5;
    const riskAdjustedScore = shouldEmergencyWithdraw
      ? 0
      : Math.max(0, snapshot.apyBps / 100 - utilPenalty * 0.4 - dropPenalty * 0.2);

    return {
      poolId: snapshot.poolId,
      severity,
      shouldEmergencyWithdraw,
      withdrawPct,
      shouldBlacklist,
      blacklisted: this.blacklistedPools.has(snapshot.poolId),
      hcsAlertLevel,
      triggeredGuards,
      reason: reasons.length > 0 ? reasons.join("; ") : "Healthy liquidity and stable utilization",
      peakTvlInWindow: peakTvl10m,
      currentTvl: snapshot.availableLiquidity,
      tvlDropPct: Number(tvlDropPct10m.toFixed(2)),
      tvlDropPct2m: Number(tvlDropPct2m.toFixed(2)),
      cashDropPct5m: Number(cashDropPct5m.toFixed(2)),
      oracleDeviationPct: Number(oracleDeviationPct.toFixed(2)),
      utilizationBps: snapshot.utilizationBps,
      riskAdjustedScore: Number(riskAdjustedScore.toFixed(2)),
    };
  }

  /**
   * Computes optimal allocation across all healthy pools (0% to CRITICAL/blacklisted pools).
   */
  public recommendAllocations(
    snapshots: PoolSnapshot[],
    evaluations: AnomalyEvaluation[],
    totalCapital: number
  ): AllocationRecommendation[] {
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));
    const scores = snapshots.map((s) => {
      const ev = evalMap.get(s.poolId);
      const safe = ev && !ev.shouldEmergencyWithdraw && !ev.blacklisted && !this.isBlacklisted(s.poolId);
      const score = safe ? Math.max(ev.riskAdjustedScore, 0.1) : 0;
      return { snapshot: s, score, ev };
    });

    const totalScore = scores.reduce((sum, x) => sum + x.score, 0);
    if (totalScore === 0 || totalCapital <= 0) {
      return scores.map(({ snapshot, ev }) => ({
        poolId: snapshot.poolId,
        poolName: snapshot.poolName,
        targetWeightPct: 0,
        targetAmount: 0,
        rationale: ev?.shouldEmergencyWithdraw
          ? `EXCLUDED: ${ev.reason}`
          : "Hold safely (no healthy yield target)",
      }));
    }

    return scores.map(({ snapshot, score, ev }) => {
      const weight = (score / totalScore) * 100;
      return {
        poolId: snapshot.poolId,
        poolName: snapshot.poolName,
        targetWeightPct: Number(weight.toFixed(1)),
        targetAmount: Number(((totalCapital * weight) / 100).toFixed(2)),
        rationale:
          score === 0
            ? `EMERGENCY EXIT: ${ev?.reason ?? "Critical risk"}`
            : `APY ${(snapshot.apyBps / 100).toFixed(2)}% | Risk-Adjusted Score ${score.toFixed(2)}`,
      };
    });
  }

  /**
   * Selects the single highest risk-adjusted return healthy non-blacklisted pool.
   */
  public selectBestPool(
    snapshots: PoolSnapshot[],
    evaluations: AnomalyEvaluation[],
    options: { requireStakeable?: boolean } = {}
  ): {
    snapshot: PoolSnapshot | null;
    evaluation: AnomalyEvaluation | null;
    rationale: string;
  } {
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));
    const candidates = snapshots
      .map((snapshot) => ({ snapshot, evaluation: evalMap.get(snapshot.poolId) }))
      .filter((item): item is { snapshot: PoolSnapshot; evaluation: AnomalyEvaluation } => {
        if (!item.evaluation || item.evaluation.shouldEmergencyWithdraw) return false;
        if (item.evaluation.blacklisted || this.isBlacklisted(item.snapshot.poolId)) return false;
        if (item.snapshot.availableLiquidity <= 0) return false;
        if (options.requireStakeable && !item.snapshot.stakeSupported) return false;
        return true;
      })
      .sort((a, b) => {
        if (b.evaluation.riskAdjustedScore !== a.evaluation.riskAdjustedScore) {
          return b.evaluation.riskAdjustedScore - a.evaluation.riskAdjustedScore;
        }
        if (b.snapshot.apyBps !== a.snapshot.apyBps) {
          return b.snapshot.apyBps - a.snapshot.apyBps;
        }
        return b.snapshot.availableLiquidity - a.snapshot.availableLiquidity;
      });

    if (candidates.length === 0) {
      return {
        snapshot: null,
        evaluation: null,
        rationale: "No healthy non-blacklisted pool passes all 5 anomaly guardrails right now.",
      };
    }

    const best = candidates[0];
    return {
      snapshot: best.snapshot,
      evaluation: best.evaluation,
      rationale: `Selected ${best.snapshot.poolName} (${(best.snapshot.apyBps / 100).toFixed(2)}% APY, ${(best.snapshot.utilizationBps / 100).toFixed(1)}% utilization, risk score ${best.evaluation.riskAdjustedScore.toFixed(2)})`,
    };
  }
}

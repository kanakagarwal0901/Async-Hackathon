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
  timestampMs: number;
  availableLiquidity: number; // in human token units
  totalAssets: number;
  utilizationBps: number; // 0 - 10000+
  apyBps: number; // e.g. 225 = 2.25%
  oraclePriceUsd?: number;
}

export interface RiskPolicy {
  maxTvlDropPct: number; // default: 50 (50% drop within window triggers emergency exit)
  windowMs: number; // default: 10 * 60 * 1000 (10 minutes)
  maxUtilizationBps: number; // default: 9500 (95%)
  maxOracleDeviationPct: number; // default: 10 (10%)
}

export type AnomalySeverity = "SAFE" | "WARNING" | "CRITICAL";

export interface AnomalyEvaluation {
  poolId: string;
  severity: AnomalySeverity;
  shouldEmergencyWithdraw: boolean;
  reason: string;
  peakTvlInWindow: number;
  currentTvl: number;
  tvlDropPct: number;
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
  maxTvlDropPct: 50,
  windowMs: 10 * 60 * 1000,
  maxUtilizationBps: 9500,
  maxOracleDeviationPct: 10,
};

/**
 * Sliding-window liquidity & risk monitor.
 * Evaluates whether any pool experienced an abnormal TVL drain (e.g. >= 50% within 10 minutes),
 * utilization crunch, or oracle divergence, and computes risk-adjusted yield weights.
 */
export class PoolAnomalyDetector {
  private history = new Map<string, PoolSnapshot[]>();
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

  /**
   * Record a new snapshot and evaluate pool health within the configured sliding window.
   */
  public evaluate(snapshot: PoolSnapshot): AnomalyEvaluation {
    const windowStart = snapshot.timestampMs - this.policy.windowMs;
    const prev = this.history.get(snapshot.poolId) ?? [];
    const pruned = [...prev.filter((s) => s.timestampMs >= windowStart), snapshot];
    this.history.set(snapshot.poolId, pruned);

    const peakTvlInWindow = pruned.reduce(
      (max, item) => (item.availableLiquidity > max ? item.availableLiquidity : max),
      snapshot.availableLiquidity
    );

    const tvlDropPct =
      peakTvlInWindow > 0
        ? ((peakTvlInWindow - snapshot.availableLiquidity) / peakTvlInWindow) * 100
        : 0;

    // Check oracle deviation across window if prices are provided
    const prices = pruned
      .map((p) => p.oraclePriceUsd)
      .filter((p): p is number => typeof p === "number" && p > 0);
    let maxPriceSpreadPct = 0;
    if (prices.length >= 2 && snapshot.oraclePriceUsd && snapshot.oraclePriceUsd > 0) {
      const refPrice = prices[0];
      maxPriceSpreadPct = (Math.abs(snapshot.oraclePriceUsd - refPrice) / refPrice) * 100;
    }

    let severity: AnomalySeverity = "SAFE";
    let shouldEmergencyWithdraw = false;
    const reasons: string[] = [];

    if (tvlDropPct >= this.policy.maxTvlDropPct) {
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      reasons.push(
        `TVL dropped ${tvlDropPct.toFixed(1)}% within ${Math.round(this.policy.windowMs / 60000)}m (threshold ${this.policy.maxTvlDropPct}%)`
      );
    } else if (tvlDropPct >= this.policy.maxTvlDropPct * 0.5) {
      severity = "WARNING";
      reasons.push(`Elevated TVL outflow (${tvlDropPct.toFixed(1)}% in window)`);
    }

    if (snapshot.utilizationBps >= this.policy.maxUtilizationBps) {
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      reasons.push(
        `Utilization spike ${(snapshot.utilizationBps / 100).toFixed(1)}% >= ${(this.policy.maxUtilizationBps / 100).toFixed(1)}%`
      );
    }

    if (maxPriceSpreadPct >= this.policy.maxOracleDeviationPct) {
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      reasons.push(`Oracle deviation ${maxPriceSpreadPct.toFixed(1)}%`);
    }

    if (snapshot.isFrozen === true || snapshot.isActive === false) {
      severity = "CRITICAL";
      shouldEmergencyWithdraw = true;
      reasons.push(snapshot.isFrozen ? "Reserve frozen on-chain" : "Reserve inactive on-chain");
    }

    // Risk-adjusted yield score (penalizes utilization > 80% and any recent TVL drop)
    const utilPenalty = snapshot.utilizationBps > 8000 ? (snapshot.utilizationBps - 8000) / 100 : 0;
    const dropPenalty = tvlDropPct * 0.5;
    const riskAdjustedScore = shouldEmergencyWithdraw
      ? 0
      : Math.max(0, snapshot.apyBps / 100 - utilPenalty * 0.4 - dropPenalty * 0.2);

    return {
      poolId: snapshot.poolId,
      severity,
      shouldEmergencyWithdraw,
      reason: reasons.length > 0 ? reasons.join("; ") : "Healthy liquidity and stable utilization",
      peakTvlInWindow,
      currentTvl: snapshot.availableLiquidity,
      tvlDropPct: Number(tvlDropPct.toFixed(2)),
      utilizationBps: snapshot.utilizationBps,
      riskAdjustedScore: Number(riskAdjustedScore.toFixed(2)),
    };
  }

  /**
   * Computes optimal allocation across all healthy pools (0% to CRITICAL pools).
   */
  public recommendAllocations(
    snapshots: PoolSnapshot[],
    evaluations: AnomalyEvaluation[],
    totalCapital: number
  ): AllocationRecommendation[] {
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));
    const scores = snapshots.map((s) => {
      const ev = evalMap.get(s.poolId);
      const score = ev && !ev.shouldEmergencyWithdraw ? Math.max(ev.riskAdjustedScore, 0.1) : 0;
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
          : "Hold safely in Bloxchain governed vault (no healthy yield target)",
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
   * Selects the single highest risk-adjusted return healthy pool from all discovered pools.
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
        if (item.snapshot.availableLiquidity <= 0) return false;
        if (options.requireStakeable && !item.snapshot.stakeSupported) return false;
        return true;
      })
      .sort((a, b) => {
        // Primary: highest risk-adjusted score; tie-breaker: highest raw APY, then liquidity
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
        rationale: "No healthy liquid pool passes anomaly guardrails right now.",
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

import { Address } from "viem";
import { AnomalyEvaluation, PoolAnomalyDetector, PoolSnapshot } from "./anomalyDetector.js";
import { AutopilotService } from "./autopilotService.js";
import { HederaAgentService } from "./hederaService.js";
import { DiscoveryResult, discoverAllOnChainPools } from "./poolDiscovery.js";
import { RealPoolStaker, WithdrawExecutionResult } from "./realStaker.js";

export interface MonitorEvent {
  id: string;
  timestampMs: number;
  type: "SCAN" | "STAKE" | "WITHDRAW" | "ANOMALY_ALERT" | "AUTO_EMERGENCY_EXIT";
  poolId?: string;
  poolName?: string;
  message: string;
  txHash?: string;
  etherscanUrl?: string;
  hcsSequenceNumber?: string;
  hcsHashscanUrl?: string;
}

export interface StakedPoolMonitorStatus {
  pool: PoolSnapshot;
  evaluation: AnomalyEvaluation;
  stakedAmount: number;
  monitoredSinceMs: number;
  status: "MONITORING_HEALTHY" | "WARNING_OUTFLOW" | "CRITICAL_EXIT_TRIGGERED";
}

export class PoolMonitorService {
  private detector: PoolAnomalyDetector;
  private staker: RealPoolStaker;
  private hedera: HederaAgentService;
  private autopilot?: AutopilotService;
  private latestDiscovery: DiscoveryResult | null = null;
  private latestEvaluations: AnomalyEvaluation[] = [];
  private scanCount = 0;
  private lastScanAtMs: number | null = null;
  private inFlightScan: Promise<{
    discovery: DiscoveryResult;
    evaluations: AnomalyEvaluation[];
    bestPool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    bestStakeablePool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    stakedPools: StakedPoolMonitorStatus[];
    autoExits: WithdrawExecutionResult[];
  }> | null = null;
  private inFlightCaller: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private monitoredSinceMap = new Map<string, number>();
  private events: MonitorEvent[] = [];
  private activeCallerAddress: Address | null = null;
  private trackedCallers = new Map<string, Address>();

  constructor(
    detector: PoolAnomalyDetector,
    staker: RealPoolStaker,
    hedera: HederaAgentService,
    autopilot?: AutopilotService
  ) {
    this.detector = detector;
    this.staker = staker;
    this.hedera = hedera;
    this.autopilot = autopilot;
  }

  public start(intervalMs = 25_000): void {
    if (this.timer) return;
    void this.scanNow("Initial on-chain pool discovery & monitor startup");
    this.timer = setInterval(() => {
      void this.scanNow("Scheduled real-time monitor tick");
    }, intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public pushEvent(event: Omit<MonitorEvent, "id" | "timestampMs">): MonitorEvent {
    const full: MonitorEvent = {
      id: `mon-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestampMs: Date.now(),
      ...event,
    };
    this.events.unshift(full);
    if (this.events.length > 30) {
      this.events = this.events.slice(0, 30);
    }
    return full;
  }

  public setActiveCaller(callerAddress: Address | null): void {
    this.activeCallerAddress = callerAddress;
  }

  public getActiveCaller(): Address | null {
    return this.activeCallerAddress;
  }

  /**
   * Executes one full real-time on-chain discovery + anomaly check across all protocols,
   * and auto-exits any staked position held by the active caller if an anomaly is triggered.
   */
  public async scanNow(
    triggerReason = "Manual scan",
    callerAddress?: Address | null,
    forceNewScan = false
  ): Promise<{
    discovery: DiscoveryResult;
    evaluations: AnomalyEvaluation[];
    bestPool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    bestStakeablePool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    stakedPools: StakedPoolMonitorStatus[];
    autoExits: WithdrawExecutionResult[];
  }> {
    if (callerAddress !== undefined) {
      this.activeCallerAddress = callerAddress;
      if (callerAddress) {
        this.trackedCallers.set(callerAddress.toLowerCase(), callerAddress);
      }
    }
    const targetCaller = callerAddress !== undefined ? callerAddress : this.activeCallerAddress;

    if (forceNewScan && this.inFlightScan) {
      await this.inFlightScan.catch(() => null);
    }

    if (
      !forceNewScan &&
      this.inFlightScan &&
      this.inFlightCaller === (targetCaller?.toLowerCase() ?? null)
    ) {
      return this.inFlightScan;
    }

    const run = (async () => {
      try {
        const discovery = await discoverAllOnChainPools(targetCaller);
        const evaluations = discovery.pools.map((p) => this.detector.evaluate(p));

        this.latestDiscovery = discovery;
        this.latestEvaluations = evaluations;
        this.scanCount += 1;
        this.lastScanAtMs = Date.now();

        const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));
        if (discovery.callerAddress) {
          this.trackedCallers.set(
            discovery.callerAddress.toLowerCase(),
            discovery.callerAddress as Address
          );
        }
        if (discovery.agentSepoliaAddress) {
          this.trackedCallers.set(
            discovery.agentSepoliaAddress.toLowerCase(),
            discovery.agentSepoliaAddress as Address
          );
        }

        const stakedPools = discovery.pools.filter(
          (p) => (p.userStaked ?? 0) > 0 || (p.autopilotStandby ?? 0) > 0
        );
        const autoExits: WithdrawExecutionResult[] = [];
        const deployedStandbySymbols = new Set<string>();

        // Also check any OTHER previously registered MetaMask callers on flagged pools so background scans rescue all users
        const flaggedPools = discovery.pools.filter((p) => evalMap.get(p.poolId)?.shouldEmergencyWithdraw);
        if (flaggedPools.length > 0 && this.autopilot?.isConfigured()) {
          for (const [key, trackedAddr] of this.trackedCallers.entries()) {
            if (discovery.callerAddress && key === discovery.callerAddress.toLowerCase()) continue;
            for (const flagged of flaggedPools) {
              const ev = evalMap.get(flagged.poolId);
              if (!ev) continue;
              const pct: 50 | 100 = ev.withdrawPct === 50 ? 50 : 100;
              try {
                const extraExit = await this.autopilot.emergencyExitPct({
                  callerAddress: trackedAddr,
                  pool: flagged,
                  withdrawPct: pct,
                  reason: `AI Autopilot Multi-Caller Guard [${ev.triggeredGuards.join("+")}]`,
                });
                if (extraExit.withdrew) {
                  autoExits.push({
                    onChain: true,
                    withdrew: true,
                    poolId: flagged.poolId,
                    poolName: flagged.poolName,
                    symbol: flagged.symbol ?? "",
                    amountWithdrawn: extraExit.amountWithdrawn,
                    withdrawTxHash: extraExit.txHash,
                    etherscanUrl: extraExit.etherscanUrl,
                    detail: extraExit.detail,
                  });
                  const audit = await this.hedera.logAuditEvent("AUTOPILOT_EMERGENCY_WITHDRAW", {
                    callerAddress: trackedAddr,
                    poolId: flagged.poolId,
                    poolName: flagged.poolName,
                    triggeredGuards: ev.triggeredGuards,
                    withdrawPct: pct,
                    amountWithdrawn: extraExit.amountWithdrawn,
                    withdrawTxHash: extraExit.txHash,
                  });
                  this.pushEvent({
                    type: "AUTO_EMERGENCY_EXIT",
                    poolId: flagged.poolId,
                    poolName: flagged.poolName,
                    message: extraExit.detail,
                    txHash: extraExit.txHash,
                    etherscanUrl: extraExit.etherscanUrl,
                    hcsSequenceNumber: audit.txId,
                    hcsHashscanUrl: audit.hashscanUrl,
                  });
                }
              } catch {
                // non-fatal per caller
              }
            }
          }
        }

        for (const stakedPool of stakedPools) {
          if (!this.monitoredSinceMap.has(stakedPool.poolId)) {
            this.monitoredSinceMap.set(stakedPool.poolId, Date.now());
          }
          const ev = evalMap.get(stakedPool.poolId);
          const symUpper = (stakedPool.symbol || "").toUpperCase();

          // Auto-deploy standby balance across optimal split if safe pool(s) open
          if (
            (stakedPool.autopilotStandby ?? 0) > 0 &&
            symUpper &&
            !deployedStandbySymbols.has(symUpper) &&
            this.autopilot?.isConfigured() &&
            discovery.callerAddress
          ) {
            deployedStandbySymbols.add(symUpper);
            const matching = discovery.pools.filter(
              (p) =>
                p.chain === "sepolia" &&
                (p.protocol === "Aave V3" || p.protocol === "GuardedYieldPool") &&
                (p.symbol || "").toUpperCase() === symUpper
            );
            try {
              const dep = await this.autopilot.deployStandbySplitIfSafe({
                callerAddress: discovery.callerAddress as Address,
                symbol: symUpper,
                poolsForSymbol: matching,
                evaluations,
                policy: this.detector.getPolicy(),
              });
              if (dep?.deployed) {
                const audit = await this.hedera.logAuditEvent("AUTOPILOT_STANDBY_SPLIT_DEPLOYED", {
                  symbol: symUpper,
                  amount: dep.amount,
                  strategy: dep.split.strategy,
                  allocations: dep.split.allocations.map((a) => ({
                    poolName: a.poolName,
                    sharePct: a.sharePct,
                    amount: a.amount,
                  })),
                  txHash: dep.txHash,
                });
                this.pushEvent({
                  type: "STAKE",
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  message: dep.split.summary,
                  txHash: dep.txHash,
                  etherscanUrl: dep.etherscanUrl,
                  hcsSequenceNumber: audit.txId,
                  hcsHashscanUrl: audit.hashscanUrl,
                });
              }
            } catch {
              // keep standby safe and retry next scan
            }
          }

          if (ev && ev.shouldEmergencyWithdraw) {
            this.pushEvent({
              type: "ANOMALY_ALERT",
              poolId: stakedPool.poolId,
              poolName: stakedPool.poolName,
              message: `[${ev.triggeredGuards.join(", ")}] Staked pool ${stakedPool.poolName}: ${ev.reason}`,
            });

            const targetWithdrawPct: 50 | 100 = ev.withdrawPct === 50 ? 50 : 100;
            let withdrewOnChain = false;

            if (
              (stakedPool.autopilotDeployed ?? 0) > 0 &&
              this.autopilot?.isConfigured() &&
              discovery.callerAddress
            ) {
              const vExit = await this.autopilot.emergencyExitPct({
                callerAddress: discovery.callerAddress as Address,
                pool: stakedPool,
                withdrawPct: targetWithdrawPct,
                reason: `AI Autopilot Guard [${ev.triggeredGuards.join("+")}]`,
              });
              if (vExit.withdrew) {
                withdrewOnChain = true;
                autoExits.push({
                  onChain: true,
                  withdrew: true,
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  symbol: stakedPool.symbol ?? "",
                  amountWithdrawn: vExit.amountWithdrawn,
                  withdrawTxHash: vExit.txHash,
                  etherscanUrl: vExit.etherscanUrl,
                  detail: vExit.detail,
                });
                const audit = await this.hedera.logAuditEvent("AUTOPILOT_EMERGENCY_WITHDRAW", {
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  triggeredGuards: ev.triggeredGuards,
                  withdrawPct: targetWithdrawPct,
                  blacklisted: ev.blacklisted,
                  hcsAlertLevel: ev.hcsAlertLevel,
                  amountWithdrawn: vExit.amountWithdrawn,
                  withdrawTxHash: vExit.txHash,
                });
                this.pushEvent({
                  type: "AUTO_EMERGENCY_EXIT",
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  message: vExit.detail,
                  txHash: vExit.txHash,
                  etherscanUrl: vExit.etherscanUrl,
                  hcsSequenceNumber: audit.txId,
                  hcsHashscanUrl: audit.hashscanUrl,
                });
              }
            }

            if (
              (stakedPool.directStaked ?? stakedPool.userStaked ?? 0) > 0 &&
              this.staker.isConfigured() &&
              discovery.callerAddress
            ) {
              const exitRes = await this.staker.rescueDelegatedCallerPosition(
                stakedPool,
                discovery.callerAddress as Address,
                `Auto emergency exit [${ev.triggeredGuards.join("+")}]`,
                targetWithdrawPct
              );
              autoExits.push(exitRes);
              if (exitRes.withdrew) {
                withdrewOnChain = true;
                const audit = await this.hedera.logAuditEvent("AUTO_EMERGENCY_WITHDRAW", {
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  triggeredGuards: ev.triggeredGuards,
                  withdrawPct: targetWithdrawPct,
                  blacklisted: ev.blacklisted,
                  hcsAlertLevel: ev.hcsAlertLevel,
                  reason: ev.reason,
                  amountWithdrawn: exitRes.amountWithdrawn,
                  withdrawTxHash: exitRes.withdrawTxHash,
                });
                this.pushEvent({
                  type: "AUTO_EMERGENCY_EXIT",
                  poolId: stakedPool.poolId,
                  poolName: stakedPool.poolName,
                  message: exitRes.detail,
                  txHash: exitRes.withdrawTxHash,
                  etherscanUrl: exitRes.etherscanUrl,
                  hcsSequenceNumber: audit.txId,
                  hcsHashscanUrl: audit.hashscanUrl,
                });
              }
            }

            if (!withdrewOnChain && ev.hcsAlertLevel === "CRITICAL") {
              const critAudit = await this.hedera.logAuditEvent("CRITICAL_POOL_ANOMALY_ALERT", {
                poolId: stakedPool.poolId,
                poolName: stakedPool.poolName,
                triggeredGuards: ev.triggeredGuards,
                withdrawPct: targetWithdrawPct,
                blacklisted: ev.blacklisted,
                reason: ev.reason,
              });
              this.pushEvent({
                type: "ANOMALY_ALERT",
                poolId: stakedPool.poolId,
                poolName: stakedPool.poolName,
                message: `HCS Critical Alert logged for ${stakedPool.poolName} (withdraw ${targetWithdrawPct}%)`,
                hcsSequenceNumber: critAudit.txId,
                hcsHashscanUrl: critAudit.hashscanUrl,
              });
            }
          }
        }

        if (autoExits.some((x) => x.withdrew)) {
          try {
            const postRescueDiscovery = await discoverAllOnChainPools(targetCaller);
            this.latestDiscovery = postRescueDiscovery;
            this.latestEvaluations = postRescueDiscovery.pools.map((p) => this.detector.evaluate(p));
          } catch {
            // keep latest snapshot if post-rescue refresh transiently fails
          }
        }

        const criticalCount = this.latestEvaluations.filter((e) => e.shouldEmergencyWithdraw).length;
        if (this.scanCount === 1 || triggerReason !== "Scheduled real-time monitor tick") {
          this.pushEvent({
            type: "SCAN",
            message: `${triggerReason}: checked ${discovery.pools.length} live pools across ${discovery.protocols.filter((p) => p.live).length} protocols (${stakedPools.length} actively staked, ${criticalCount} anomaly-flagged).`,
          });
        }

        return this.getSnapshotState(autoExits);
      } finally {
        this.inFlightScan = null;
        this.inFlightCaller = null;
      }
    })();

    this.inFlightScan = run;
    this.inFlightCaller = targetCaller?.toLowerCase() ?? null;
    return run;
  }

  public getSnapshotState(autoExits: WithdrawExecutionResult[] = []) {
    const discovery: DiscoveryResult = this.latestDiscovery ?? {
      discoveredAtMs: Date.now(),
      callerAddress: this.activeCallerAddress,
      agentSepoliaAddress: null,
      agentSepoliaEthBalance: null,
      agentHederaAccountId: process.env.HEDERA_ACCOUNT_ID?.trim() || null,
      agentHederaHbarBalance: null,
      aavePoolAddress: null,
      autopilotVaultAddress: this.autopilot?.getVaultAddress() ?? null,
      protocols: [],
      pools: [],
    };
    const evaluations = this.latestEvaluations;
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));

    const bestPool = this.detector.selectBestPool(discovery.pools, evaluations, {
      requireStakeable: false,
    });
    const bestStakeablePool = this.detector.selectBestPool(discovery.pools, evaluations, {
      requireStakeable: true,
    });

    const stakedPools: StakedPoolMonitorStatus[] = discovery.pools
      .filter((p) => (p.userStaked ?? 0) > 0 || (p.autopilotStandby ?? 0) > 0)
      .map((pool) => {
        const evaluation = evalMap.get(pool.poolId) ?? this.detector.evaluate(pool);
        const status: StakedPoolMonitorStatus["status"] = evaluation.shouldEmergencyWithdraw
          ? "CRITICAL_EXIT_TRIGGERED"
          : evaluation.severity === "WARNING"
            ? "WARNING_OUTFLOW"
            : "MONITORING_HEALTHY";
        return {
          pool,
          evaluation,
          stakedAmount: (pool.userStaked ?? 0) + (pool.autopilotStandby ?? 0),
          monitoredSinceMs: this.monitoredSinceMap.get(pool.poolId) ?? discovery.discoveredAtMs,
          status,
        };
      });

    return {
      discovery,
      evaluations,
      bestPool,
      bestStakeablePool,
      stakedPools,
      autoExits,
      monitor: {
        active: Boolean(this.timer),
        scanCount: this.scanCount,
        lastScanAtMs: this.lastScanAtMs,
        stakedCount: stakedPools.length,
        blacklistedPools: this.detector.getBlacklistedPools(),
        events: this.events,
      },
    };
  }
}

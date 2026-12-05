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
  private isScanning = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private monitoredSinceMap = new Map<string, number>();
  private events: MonitorEvent[] = [];
  private activeCallerAddress: Address | null = null;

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
    callerAddress?: Address | null
  ): Promise<{
    discovery: DiscoveryResult;
    evaluations: AnomalyEvaluation[];
    bestPool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    bestStakeablePool: ReturnType<PoolAnomalyDetector["selectBestPool"]>;
    stakedPools: StakedPoolMonitorStatus[];
    autoExits: WithdrawExecutionResult[];
  }> {
    if (callerAddress) {
      this.activeCallerAddress = callerAddress;
    }
    const targetCaller = callerAddress || this.activeCallerAddress;

    if (
      this.isScanning &&
      this.latestDiscovery &&
      (!targetCaller || this.latestDiscovery.callerAddress?.toLowerCase() === targetCaller.toLowerCase())
    ) {
      return this.getSnapshotState();
    }

    this.isScanning = true;
    try {
      const discovery = await discoverAllOnChainPools(targetCaller);
      const evaluations = discovery.pools.map((p) => this.detector.evaluate(p));

      this.latestDiscovery = discovery;
      this.latestEvaluations = evaluations;
      this.scanCount += 1;
      this.lastScanAtMs = Date.now();

      const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));
      const stakedPools = discovery.pools.filter(
        (p) => (p.userStaked ?? 0) > 0 || (p.autopilotStandby ?? 0) > 0
      );
      const autoExits: WithdrawExecutionResult[] = [];

      for (const stakedPool of stakedPools) {
        if (!this.monitoredSinceMap.has(stakedPool.poolId)) {
          this.monitoredSinceMap.set(stakedPool.poolId, Date.now());
        }
        const ev = evalMap.get(stakedPool.poolId);

        // Auto-deploy safe standby balance if pool is now healthy & open
        if (
          (stakedPool.autopilotStandby ?? 0) > 0 &&
          ev &&
          !ev.shouldEmergencyWithdraw &&
          !ev.blacklisted &&
          stakedPool.isActive !== false &&
          !stakedPool.isFrozen &&
          stakedPool.availableLiquidity > 0 &&
          this.autopilot?.isConfigured() &&
          discovery.callerAddress
        ) {
          try {
            const dep = await this.autopilot.deployStandbyIfSafe({
              callerAddress: discovery.callerAddress as Address,
              pool: stakedPool,
            });
            if (dep?.deployed) {
              const audit = await this.hedera.logAuditEvent("AUTOPILOT_STANDBY_DEPLOYED", {
                poolId: stakedPool.poolId,
                poolName: stakedPool.poolName,
                amount: dep.amount,
                txHash: dep.txHash,
              });
              this.pushEvent({
                type: "STAKE",
                poolId: stakedPool.poolId,
                poolName: stakedPool.poolName,
                message: `AI Autopilot auto-deployed ${dep.amount.toFixed(4)} ${stakedPool.symbol} standby into ${stakedPool.poolName}.`,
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

          // 1. Rescue SentinelAutopilotVault position automatically back to callerAddress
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

          // 2. Also rescue any direct delegated Aave aTokens held by callerAddress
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

      const criticalCount = evaluations.filter((e) => e.shouldEmergencyWithdraw).length;
      if (this.scanCount === 1 || triggerReason !== "Scheduled real-time monitor tick") {
        this.pushEvent({
          type: "SCAN",
          message: `${triggerReason}: checked ${discovery.pools.length} live pools across ${discovery.protocols.filter((p) => p.live).length} protocols (${stakedPools.length} actively staked, ${criticalCount} anomaly-flagged).`,
        });
      }

      return this.getSnapshotState(autoExits);
    } finally {
      this.isScanning = false;
    }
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

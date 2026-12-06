"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Coins,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  GUARD_LABELS,
  type AgentCapabilities,
  type BlacklistedPoolEntry,
  type EnsResolution,
  type GuardrailTrace,
  type LivePool,
  type MonitorEvent,
  type PnlSummary,
  type RiskPolicy,
  type TriggeredGuardId,
} from "@/types/sentinel";

interface ExploitRescueReport {
  mode: "TIER1_50" | "TIER3_100";
  drainBps: number;
  poolId: string;
  poolName: string;
  demoStakeTxHash?: string;
  demoStakeEtherscanUrl?: string;
  drainTxHash: string;
  drainEtherscanUrl: string;
  drainSink?: string;
  liquidityBefore: number;
  liquidityAfter: number;
  drainedAmount: number;
  evaluation?: {
    severity: string;
    withdrawPct: number;
    blacklisted: boolean;
    triggeredGuards: TriggeredGuardId[];
    reason: string;
    tvlDropPct: number;
    tvlDropPct2m: number;
  };
  autoExits: Array<{
    withdrew: boolean;
    poolName: string;
    symbol: string;
    amountWithdrawn: number;
    withdrawTxHash?: string;
    etherscanUrl?: string;
    detail: string;
  }>;
}

interface GuardVerifyReport {
  policy: RiskPolicy;
  scenarios: Array<{
    id: string;
    label: string;
    severity: string;
    withdrawPct: number;
    blacklisted: boolean;
    hcsAlertLevel: string;
    triggeredGuards: TriggeredGuardId[];
    reason: string;
  }>;
  liveBlockedPools: Array<{
    poolId: string;
    poolName: string;
    protocol: string;
    utilizationPct: number;
    guards: TriggeredGuardId[];
    reason: string;
  }>;
}

interface DemoLabPanelProps {
  agentUrl: string;
  agentOnline: boolean;
  connectedWallet: string | null;
  autopilotVaultAddress: string | null;
  bloxchainAccount: string;
  sepoliaAccount: string;
  hederaAccount: string;
  pools: LivePool[];
  scanCount: number;
  policy: RiskPolicy | null;
  capabilities: AgentCapabilities | null;
  blacklistedPools: BlacklistedPoolEntry[];
  monitorEvents: MonitorEvent[];
  pnlSummary: PnlSummary | null;
  guardrailTrace: GuardrailTrace | null;
  ensInput: string;
  ensResult: EnsResolution | null;
  ensLoading: boolean;
  busyAction: string | null;
  onBackToOverview: () => void;
  onRefreshScan: () => Promise<void>;
  onApplyAgentState: (state: Record<string, unknown>) => void;
  onTestGuardrail: (mode: "ALLOWED" | "REJECTED") => Promise<void>;
  onRunX402AutoPay: () => Promise<void>;
  onResolveEns: () => Promise<void>;
  onMintTestTokens: (symbol: string) => Promise<void>;
  onFetchPnlLedger: () => Promise<void>;
}

export function DemoLabPanel({
  agentUrl,
  agentOnline,
  connectedWallet,
  autopilotVaultAddress,
  bloxchainAccount,
  sepoliaAccount,
  pools,
  policy,
  capabilities,
  monitorEvents,
  pnlSummary,
  guardrailTrace,
  ensInput,
  ensResult,
  ensLoading,
  busyAction,
  onBackToOverview,
  onRefreshScan,
  onApplyAgentState,
  onTestGuardrail,
  onRunX402AutoPay,
  onResolveEns,
  onMintTestTokens,
  onFetchPnlLedger,
}: DemoLabPanelProps) {
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [exploitReport, setExploitReport] = useState<ExploitRescueReport | null>(null);
  const [restoreReport, setRestoreReport] = useState<{
    poolName: string;
    restoredAmount: number;
    sourceTreasury?: string;
    restoreEtherscanUrl?: string;
  } | null>(null);
  const [guardReport, setGuardReport] = useState<GuardVerifyReport | null>(null);

  const [splitSymbol, setSplitSymbol] = useState<string>("");
  const [splitAmount, setSplitAmount] = useState<string>("");
  const [splitResult, setSplitResult] = useState<{
    symbol: string;
    totalAmount: number;
    strategy: string;
    blendedApyBps: number;
    totalEstimatedAnnualYield: number;
    optimizationGainYield: number;
    summary: string;
    allocations: Array<{
      poolId: string;
      poolName: string;
      protocol: string;
      amount: number;
      sharePct: number;
      preDepositApyBps: number;
      projectedPostDepositApyBps: number;
    }>;
  } | null>(null);

  const guardedPools = pools.filter((p) => p.protocol === "GuardedYieldPool");
  const criticalPools = pools.filter((p) => p.severity === "CRITICAL" || p.blacklisted);
  const safePools = pools.filter((p) => p.severity === "SAFE" && !p.blacklisted);
  const activeGuardedInvested = guardedPools.filter((p) => p.userStaked > 0);
  const totalGuardedUserStaked = guardedPools.reduce((acc, p) => acc + p.userStaked, 0);

  const runAbnormalityDemo = async (poolId: string, mode: "TIER1_50" | "TIER3_100") => {
    setDemoBusy(`crash-${poolId}-${mode}`);
    setDemoError(null);
    setRestoreReport(null);
    try {
      const res = await fetch(`${agentUrl}/api/demo/abnormality-rescue`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poolId,
          mode,
          callerAddress: connectedWallet || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDemoError(data.error || "Pool crash simulation failed");
        return;
      }
      setExploitReport(data as ExploitRescueReport);
      if (data.state) onApplyAgentState(data.state);
      await onFetchPnlLedger();
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to connect to local agent");
    } finally {
      setDemoBusy(null);
    }
  };

  const runRestorePool = async (poolId: string) => {
    setDemoBusy(`restore-${poolId}`);
    setDemoError(null);
    try {
      const matchDrain = exploitReport?.poolId === poolId ? exploitReport.drainedAmount : 0;
      const res = await fetch(`${agentUrl}/api/demo/restore-pool`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poolId,
          restoreAmount: matchDrain > 0 ? Math.ceil(matchDrain) : 0,
          callerAddress: connectedWallet || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDemoError(data.error || "Pool restore failed");
        return;
      }
      if (data.state) onApplyAgentState(data.state);
      if (exploitReport?.poolId === poolId) setExploitReport(null);
      setRestoreReport({
        poolName: String(data.poolName || "Pool"),
        restoredAmount: Number(data.restoredAmount ?? 0),
        sourceTreasury: data.sourceTreasury ? String(data.sourceTreasury) : undefined,
        restoreEtherscanUrl: data.restoreEtherscanUrl ? String(data.restoreEtherscanUrl) : undefined,
      });
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to restore pool");
    } finally {
      setDemoBusy(null);
    }
  };

  const runVerifyGuards = async () => {
    setDemoBusy("verify-guards");
    setDemoError(null);
    try {
      const res = await fetch(`${agentUrl}/api/demo/verify-guards`, {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setDemoError(data.error || "Guard verification failed");
        return;
      }
      setGuardReport(data as GuardVerifyReport);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Agent unreachable");
    } finally {
      setDemoBusy(null);
    }
  };

  const runSplitPreview = async (sym = splitSymbol, amtStr = splitAmount) => {
    setDemoBusy("split-preview");
    setDemoError(null);
    try {
      const res = await fetch(`${agentUrl}/api/autopilot/preview`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: sym,
          amount: Number(amtStr),
          callerAddress: connectedWallet || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDemoError(data.error || "Split preview failed");
        return;
      }
      setSplitResult(data);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Agent unreachable");
    } finally {
      setDemoBusy(null);
    }
  };

  const tokenOptions = Array.from(
    new Set(
      pools
        .filter(
          (p) => p.chain === "sepolia" && (p.protocol === "Aave V3" || p.protocol === "GuardedYieldPool")
        )
        .map((p) => p.symbol.toUpperCase())
    )
  );
  if (tokenOptions.includes("WETH") && !tokenOptions.includes("ETH")) {
    tokenOptions.unshift("ETH");
  }

  useEffect(() => {
    if (tokenOptions.length === 0) return;
    if (!splitSymbol || !tokenOptions.includes(splitSymbol)) {
      const symCounts = new Map<string, number>();
      for (const p of safePools) {
        const s = p.symbol.toUpperCase();
        symCounts.set(s, (symCounts.get(s) ?? 0) + 1);
      }
      const multiPoolSym = tokenOptions.find((sym) => (symCounts.get(sym) ?? 0) >= 2);
      setSplitSymbol(multiPoolSym ?? tokenOptions[0]);
    }
  }, [pools, safePools, splitSymbol, tokenOptions]);

  const activeSplitPools = pools.filter((p) => {
    const target = splitSymbol.toUpperCase() === "ETH" ? "WETH" : splitSymbol.toUpperCase();
    return p.chain === "sepolia" && p.symbol.toUpperCase() === target && p.availableLiquidity > 0;
  });
  const totalLivePoolLiquidity = activeSplitPools.reduce((acc, p) => acc + p.availableLiquidity, 0);
  const splitPresetAmount =
    totalLivePoolLiquidity > 0
      ? Number((totalLivePoolLiquidity * 0.75).toPrecision(2)).toString()
      : "";

  useEffect(() => {
    if (!splitAmount && splitPresetAmount) {
      setSplitAmount(splitPresetAmount);
    }
  }, [splitAmount, splitPresetAmount]);

  return (
    <div className="space-y-6 anim-tab">
      {/* Simple 3-Step Judge Demo Header */}
      <section className="mono-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-[-0.025em] text-[var(--text)]">
              Live Crash Simulator (Pool A &amp; Pool B)
            </h1>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed">
              Invest <strong className="text-[var(--text)]">mUSDC</strong> on Overview so the AI
              optimizes across pools, crash either pool below on Sepolia, then go back Home to see
              your rescued funds safely returned.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToOverview}
            className="h-10 px-5 rounded-full mono-btn-secondary text-[13px] font-medium inline-flex items-center justify-center gap-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home Overview
          </button>
        </div>

        {/* Crisp 3-Step Flow */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
          <div className="p-4 rounded-xl mono-subcard space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--faint)]">
              Step 1 · Home Overview
            </div>
            <div className="font-semibold text-[var(--text)]">
              {connectedWallet
                ? totalGuardedUserStaked > 0
                  ? `${totalGuardedUserStaked.toFixed(2)} mUSDC Live in Pools`
                  : "Invest mUSDC via AI Autopilot"
                : "Connect MetaMask & Invest mUSDC"}
            </div>
            <p className="text-[12px] text-[var(--muted)]">
              {activeGuardedInvested.length > 0
                ? `Active in ${activeGuardedInvested.map((p) => p.poolName).join(" & ")}.`
                : "AI automatically splits your mUSDC across healthy pools to maximize profit."}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-highlight)] bg-[var(--surface-muted)] space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text)]">
              Step 2 · Simulate Crash Here
            </div>
            <div className="font-semibold text-[var(--text)]">Drain Pool A or Pool B On-Chain</div>
            <p className="text-[12px] text-[var(--muted)]">
              Fires a real Sepolia exploit drain (`simulateExploitDrain`), triggering our AI
              guardian to auto-withdraw immediately.
            </p>
          </div>

          <div className="p-4 rounded-xl mono-subcard space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--faint)]">
              Step 3 · Verify on Home
            </div>
            <div className="font-semibold text-[var(--text)]">Money Saved Automatically</div>
            <p className="text-[12px] text-[var(--muted)]">
              Return to Overview to see your rescued mUSDC back in MetaMask with Etherscan &amp;
              Hedera proofs.
            </p>
          </div>
        </div>

        {demoError && (
          <div className="p-3.5 rounded-xl border border-[var(--border-highlight)] bg-[var(--err-bg)] text-[13px] text-[var(--err-text)]">
            {demoError}
          </div>
        )}
      </section>

      {/* Main Crash Controls: Pool A and Pool B Side by Side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {guardedPools.length === 0 ? (
          <div className="md:col-span-2 mono-card rounded-2xl p-6 text-[14px] text-[var(--muted)]">
            Loading live Sepolia Pool A &amp; Pool B...
          </div>
        ) : (
          guardedPools.map((pool, idx) => {
            const label = idx === 0 ? "Pool A" : "Pool B";
            const isCrit = pool.severity === "CRITICAL" || pool.blacklisted;
            const crashKeyFull = `crash-${pool.poolId}-TIER3_100`;
            const crashKeyHalf = `crash-${pool.poolId}-TIER1_50`;
            const restoreKey = `restore-${pool.poolId}`;
            const userAmount = pool.userStaked;

            return (
              <section
                key={pool.poolId}
                className={`mono-card rounded-2xl p-6 flex flex-col justify-between gap-5 ${
                  isCrit ? "border-[var(--err-border)]" : ""
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[12px] font-medium text-[var(--faint)]">{label}</div>
                      <h2 className="text-[19px] font-semibold text-[var(--text)] tracking-tight">
                        {pool.poolName}
                      </h2>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium shrink-0 ${
                        isCrit ? "status-err-pill" : "status-ok-pill"
                      }`}
                    >
                      {isCrit ? "Crashed · Blacklisted" : "Healthy · Safe"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-[12px] tabular-nums">
                    <div className="p-3 rounded-xl mono-subcard">
                      <div className="text-[var(--faint)]">Yearly Return</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-[var(--text)]">
                        {(pool.apyBps / 100).toFixed(2)}%
                      </div>
                    </div>
                    <div className="p-3 rounded-xl mono-subcard">
                      <div className="text-[var(--faint)]">Pool Liquidity</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-[var(--text)]">
                        {pool.availableLiquidity.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}{" "}
                        {pool.symbol}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl mono-subcard">
                      <div className="text-[var(--faint)]">Your Deposit</div>
                      <div
                        className={`mt-0.5 text-[15px] font-semibold ${
                          userAmount > 0 ? "text-[var(--ok-text)]" : "text-[var(--muted)]"
                        }`}
                      >
                        {connectedWallet ? `${userAmount.toFixed(2)} ${pool.symbol}` : "0"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => void runAbnormalityDemo(pool.poolId, "TIER3_100")}
                    disabled={demoBusy !== null || !agentOnline}
                    className="w-full h-11 px-5 rounded-full mono-btn-primary text-[14px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-45"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    {demoBusy === crashKeyFull
                      ? `Crashing ${label} & Auto-Rescuing...`
                      : `Simulate ${label} Crash (-60% Drain)`}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => void runAbnormalityDemo(pool.poolId, "TIER1_50")}
                      disabled={demoBusy !== null || !agentOnline}
                      className="h-8 px-3.5 rounded-full mono-btn-secondary font-medium disabled:opacity-45"
                    >
                      {demoBusy === crashKeyHalf ? "Draining 20%..." : "Fast Velocity (-20% -> 100% Rescue)"}
                    </button>

                    <button
                      type="button"
                      onClick={() => void runRestorePool(pool.poolId)}
                      disabled={demoBusy !== null || !agentOnline}
                      className="h-8 px-3 rounded-full border border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center gap-1.5 disabled:opacity-45"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {demoBusy === restoreKey ? "Restoring from Treasury..." : `Restore ${label}`}
                    </button>
                  </div>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* Clear Treasury Restore Receipt */}
      {restoreReport && (
        <section className="mono-card rounded-2xl p-5 border-[var(--ok-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold text-[var(--ok-text)]">
              Pool Restored from Treasury · {restoreReport.poolName}
            </div>
            <div className="text-[15px] font-semibold text-[var(--text)] mt-0.5 tabular-nums">
              {restoreReport.restoredAmount > 0
                ? `Returned ${restoreReport.restoredAmount.toFixed(2)} mUSDC from Treasury ${restoreReport.sourceTreasury ? `${restoreReport.sourceTreasury.slice(0, 6)}...${restoreReport.sourceTreasury.slice(-4)}` : ""} back into pool & cleared cooldown.`
                : "Simulated debt cleared & pool cooldown reset to Healthy."}
            </div>
          </div>
          {restoreReport.restoreEtherscanUrl && (
            <a
              href={restoreReport.restoreEtherscanUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text)] underline"
            >
              Restore Tx Etherscan <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          )}
        </section>
      )}

      {/* Clear On-Chain Rescue Receipt Right After Crashing Pool A or Pool B */}
      {exploitReport && (
        <section className="mono-card rounded-2xl p-6 space-y-4 border-[var(--ok-border)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[12px] font-semibold text-[var(--ok-text)]">
                AI Rescue Complete · {exploitReport.poolName}
              </div>
              <h3 className="text-[18px] font-semibold text-[var(--text)]">
                {exploitReport.autoExits.some((x) => x.withdrew)
                  ? `Agent Automatically Withdrew ${exploitReport.autoExits
                      .filter((x) => x.withdrew)
                      .reduce((s, x) => s + x.amountWithdrawn, 0)
                      .toFixed(4)} mUSDC & Saved Your Funds`
                  : "Pool Crash Detected & Blacklisted On-Chain"}
              </h3>
            </div>

            <button
              type="button"
              onClick={onBackToOverview}
              className="h-10 px-5 rounded-full mono-btn-primary text-[13px] font-medium inline-flex items-center gap-2"
            >
              Back to Home Overview
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] tabular-nums">
            <div className="p-3.5 rounded-xl mono-subcard">
              <div className="text-[11px] text-[var(--faint)]">1. Simulated Pool Crash</div>
              <div className="font-semibold text-[var(--text)] mt-0.5">
                -{exploitReport.drainedAmount.toFixed(2)} mUSDC (
                {(exploitReport.drainBps / 100).toFixed(0)}%)
              </div>
              <div className="text-[12px] text-[var(--muted)]">
                Liquidity: {exploitReport.liquidityBefore.toFixed(2)} &rarr;{" "}
                {exploitReport.liquidityAfter.toFixed(2)}
              </div>
              {exploitReport.drainSink && (
                <div className="text-[11px] text-[var(--muted)] mt-0.5">
                  Drained &rarr; Treasury {exploitReport.drainSink.slice(0, 6)}...
                  {exploitReport.drainSink.slice(-4)}
                </div>
              )}
              <a
                href={exploitReport.drainEtherscanUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-[12px] text-[var(--text)] underline"
              >
                Crash Tx Etherscan <ArrowUpRight className="w-3 h-3" />
              </a>
            </div>

            <div className="p-3.5 rounded-xl mono-subcard">
              <div className="text-[11px] text-[var(--faint)]">2. AI Anomaly Detection</div>
              <div className="font-semibold text-[var(--text)] mt-0.5">
                {exploitReport.evaluation?.triggeredGuards.map((g) => GUARD_LABELS[g]).join(", ") ||
                  "Abnormality Detected"}
              </div>
              <div className="text-[12px] text-[var(--muted)] mt-0.5">
                Pool Blacklisted: {exploitReport.evaluation?.blacklisted ? "YES" : "NO"} · Exit{" "}
                {exploitReport.evaluation?.withdrawPct ?? 100}%
              </div>
            </div>

            <div className="p-3.5 rounded-xl mono-subcard">
              <div className="text-[11px] text-[var(--faint)]">3. Agent Auto-Withdrawal</div>
              {exploitReport.autoExits.filter((x) => x.withdrew).length > 0 ? (
                exploitReport.autoExits
                  .filter((x) => x.withdrew)
                  .map((ex, i) => (
                    <div key={i} className="mt-0.5 space-y-1">
                      <div className="font-semibold text-[var(--ok-text)]">
                        Saved {ex.amountWithdrawn.toFixed(4)} {ex.symbol} &rarr; Wallet
                      </div>
                      {ex.etherscanUrl && (
                        <a
                          href={ex.etherscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-[var(--text)] underline"
                        >
                          Rescue Tx Etherscan <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))
              ) : (
                <div className="text-[12px] text-[var(--muted)] mt-0.5">
                  Pool flagged CRITICAL &amp; blocked before funds could be deployed.
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Collapsible Advanced Protocol Tools (Kept Out of Judges' Way Unless Opened) */}
      <details className="mono-card rounded-2xl p-5">
        <summary className="cursor-pointer list-none flex items-center justify-between text-[14px] font-semibold text-[var(--text)]">
          <span>Advanced Protocol Verification Tools (Split Simulator, 5 Guards, Bloxchain, Hedera x402, ENSv2)</span>
          <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
        </summary>

        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-6 mono-subcard rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[var(--text)]" />
                  <h3 className="text-[15px] font-semibold text-[var(--text)]">
                    Multi-Pool Profit Split Preview
                  </h3>
                </div>
                {connectedWallet && splitSymbol && splitSymbol !== "ETH" && (
                  <button
                    type="button"
                    onClick={() => void onMintTestTokens(splitSymbol)}
                    disabled={busyAction !== null}
                    className="text-[12px] font-medium text-[var(--text)] underline underline-offset-4 disabled:opacity-45"
                  >
                    Faucet {splitSymbol}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={splitSymbol}
                  onChange={(e) => {
                    setSplitSymbol(e.target.value);
                    setSplitAmount("");
                  }}
                  aria-label="Select demo token"
                  className="h-9 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] px-3.5 text-[13px] font-medium text-[var(--text)]"
                >
                  {tokenOptions.length === 0 ? (
                    <option value="">Loading...</option>
                  ) : (
                    tokenOptions.map((sym) => (
                      <option key={sym} value={sym}>
                        {sym}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="number"
                  value={splitAmount}
                  onChange={(e) => setSplitAmount(e.target.value)}
                  placeholder={splitPresetAmount || "Amount"}
                  aria-label="Demo investment amount"
                  className="w-32 h-9 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] px-3.5 text-[13px] font-medium text-[var(--text)] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => void runSplitPreview()}
                  disabled={demoBusy !== null || !agentOnline}
                  className="h-9 px-4 rounded-full mono-btn-primary text-[13px] font-medium disabled:opacity-45"
                >
                  {demoBusy === "split-preview" ? "Computing..." : "Compute Live Split"}
                </button>
              </div>

              {splitResult && (
                <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] space-y-2 text-[12px] tabular-nums">
                  <div className="flex items-center justify-between font-semibold text-[var(--text)]">
                    <span>{splitResult.strategy}</span>
                    <span>{(splitResult.blendedApyBps / 100).toFixed(2)}% Blended APY</span>
                  </div>
                  <p className="text-[var(--muted)]">{splitResult.summary}</p>
                  {splitResult.allocations.map((a) => (
                    <div key={a.poolId} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text)]">
                        {a.sharePct}% &rarr; {a.poolName}
                      </span>
                      <span className="text-[var(--muted)]">
                        {a.amount.toLocaleString()} {splitResult.symbol}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-6 mono-subcard rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--text)]" />
                  <h3 className="text-[15px] font-semibold text-[var(--text)]">
                    5-Tier Defense Engine &amp; Guard-4 Blocks
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => void runVerifyGuards()}
                  disabled={demoBusy !== null || !agentOnline}
                  className="h-8 px-3.5 rounded-full mono-btn-primary text-[12px] font-medium disabled:opacity-45"
                >
                  {demoBusy === "verify-guards" ? "Verifying..." : "Verify 5 Guards"}
                </button>
              </div>
              <p className="text-[12px] text-[var(--muted)]">
                Currently blocked live on Sepolia: {criticalPools.length} vaults. Policy:{" "}
                {policy ? `${policy.fastVelocityDropPct}%` : "—"}/
                {policy ? `${policy.sustainedDrainDropPct}%` : "—"}/
                {policy ? `${policy.maxTvlDropPct}%` : "—"} drops.
              </p>
              {guardReport && (
                <div className="space-y-1.5 text-[12px]">
                  {guardReport.scenarios.map((sc) => (
                    <div
                      key={sc.id}
                      className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[var(--text)]">{sc.label}</span>
                      <span className="px-2 py-0.5 rounded-full status-err-pill text-[11px] font-medium shrink-0">
                        {sc.withdrawPct}% Exit · {sc.hcsAlertLevel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="mono-subcard rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
                  <Lock className="w-4 h-4" /> Bloxchain GuardController
                </span>
                {autopilotVaultAddress && (
                  <a
                    href={`https://sepolia.etherscan.io/address/${bloxchainAccount || autopilotVaultAddress}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] underline text-[var(--muted)]"
                  >
                    Contract
                  </a>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void onTestGuardrail("ALLOWED")}
                  disabled={busyAction !== null}
                  className="h-8 px-3 rounded-full mono-btn-primary text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-45"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> ALLOWED
                </button>
                <button
                  type="button"
                  onClick={() => void onTestGuardrail("REJECTED")}
                  disabled={busyAction !== null}
                  className="h-8 px-3 rounded-full mono-btn-secondary text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-45"
                >
                  <XCircle className="w-3.5 h-3.5" /> REJECTED
                </button>
              </div>
              {guardrailTrace && (
                <div className="text-[11px] text-[var(--muted)] break-all">
                  {guardrailTrace.title}: {guardrailTrace.detail}
                </div>
              )}
            </section>

            <section className="mono-subcard rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
                  <Activity className="w-4 h-4" /> Hedera x402 + HCS
                </span>
                <span className="text-[12px] text-[var(--muted)] tabular-nums">
                  {pnlSummary ? `Net ${pnlSummary.netProfitHbar.toFixed(4)} HBAR` : "Live P&L"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void onRunX402AutoPay()}
                disabled={busyAction !== null}
                className="w-full h-8 px-3 rounded-full mono-btn-primary text-[12px] font-medium disabled:opacity-45"
              >
                {busyAction === "x402"
                  ? "Settling..."
                  : `Run x402 Check (${capabilities?.x402PriceHbar ?? "Live"} HBAR)`}
              </button>
              {monitorEvents[0]?.hcsHashscanUrl && (
                <a
                  href={monitorEvents[0].hcsHashscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] underline text-[var(--text)]"
                >
                  HCS Receipt #{monitorEvents[0].hcsSequenceNumber} <ArrowUpRight className="w-3 h-3" />
                </a>
              )}
            </section>

            <section className="mono-subcard rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
                  <AlertTriangle className="w-4 h-4" /> ENSv2 &amp; Live Scan
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  {sepoliaAccount ? `${sepoliaAccount.slice(0, 6)}...` : "No wallet"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void onResolveEns()}
                  disabled={ensLoading || !ensInput.trim()}
                  className="h-8 px-3 rounded-full mono-btn-secondary text-[12px] font-medium disabled:opacity-45"
                >
                  {ensLoading ? "Resolving..." : "Verify ENSv2"}
                </button>
                <button
                  type="button"
                  onClick={() => void onRefreshScan()}
                  disabled={busyAction !== null}
                  className="h-8 px-3 rounded-full mono-btn-primary text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-45"
                >
                  <RefreshCw className="w-3 h-3" /> Scan Now
                </button>
              </div>
              {ensResult && (
                <div className="text-[11px] text-[var(--muted)] truncate">
                  {ensResult.ensName}: {ensResult.resolvedAddress ?? "Not resolved"}
                </div>
              )}
            </section>
          </div>
        </div>
      </details>
    </div>
  );
}

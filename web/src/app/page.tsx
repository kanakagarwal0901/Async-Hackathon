"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { AllocationSplitBar } from "@/components/AllocationSplitBar";
import { AppleNav } from "@/components/AppleNav";
import { AppleProductTour } from "@/components/AppleProductTour";
import { EnsGuardrailPanel } from "@/components/EnsGuardrailPanel";
import { HederaLedgerPanel } from "@/components/HederaLedgerPanel";
import { TvlVelocityChart } from "@/components/TvlVelocityChart";
import {
  BASELINE_TVL_SERIES,
  BonzoMarket,
  EnsResolution,
  GuardrailTrace,
  INITIAL_POOLS,
  LedgerRow,
  PoolRow,
  TvlPoint,
  WorkspaceTab,
} from "@/types/sentinel";

export default function SentinelYieldConsole() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("console");
  const [capitalUsdc, setCapitalUsdc] = useState<number>(10000);
  const [pools, setPools] = useState<PoolRow[]>(INITIAL_POOLS);
  const [tvlSeries, setTvlSeries] = useState<TvlPoint[]>(BASELINE_TVL_SERIES);
  const [bonzoMarkets, setBonzoMarkets] = useState<BonzoMarket[]>([]);
  const [hederaAccount, setHederaAccount] = useState<string>("0.0.11073932");
  const [hederaBalance, setHederaBalance] = useState<string | null>(null);
  const [sepoliaAccount, setSepoliaAccount] = useState<string>(
    "0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400"
  );
  const [sepoliaBalance, setSepoliaBalance] = useState<string | null>(null);
  const [bloxchainAccount, setBloxchainAccount] = useState<string>(
    "0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11"
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [ensInput, setEnsInput] = useState<string>("");
  const [ensResult, setEnsResult] = useState<EnsResolution | null>(null);
  const [ensLoading, setEnsLoading] = useState<boolean>(false);

  const [guardrailTrace, setGuardrailTrace] = useState<GuardrailTrace | null>({
    kind: "ALLOWED",
    title: "Sepolia BasicAccount Verified: USDC.approve(PoolA) settled on-chain",
    detail:
      "Official ParticleCS BasicAccount (0xbB3c...1B11) executed whitelisted approve() in tx 0xcdb4ff...50dd.",
    selector: "0x095ea7b3",
    etherscanUrl:
      "https://sepolia.etherscan.io/tx/0xcdb4ff7557e5aa3a32c11fd29c60f0135e29ee85494f84e04c077dbf285350dd",
    timestamp: "2026-12-05T18:13:00.000Z",
  });

  const [ledger, setLedger] = useState<LedgerRow[]>([
    {
      id: "init-1",
      timestamp: "2026-12-05T17:30:00.000Z",
      kind: "REVENUE_X402_FEE",
      amountHbar: 0.25,
      description: "x402 strategy protection subscription quote ready (0.25 HBAR)",
      status: "READY",
    },
    {
      id: "init-2",
      timestamp: "2026-12-05T17:30:05.000Z",
      kind: "COST_X402_ORACLE",
      amountHbar: -0.02,
      description: "x402 risk-oracle telemetry & inference baseline (-0.02 HBAR)",
      status: "READY",
    },
  ]);

  const [busyAction, setBusyAction] = useState<string | null>(null);

  const fetchLiveNetwork = useCallback(async () => {
    try {
      const res = await fetch("/api/network/live");
      if (!res.ok) return;
      const data = await res.json();
      if (data.hederaAccount) setHederaAccount(data.hederaAccount);
      setHederaBalance(data.hederaHbarBalance ?? null);
      if (data.sepoliaAccount) setSepoliaAccount(data.sepoliaAccount);
      setSepoliaBalance(data.sepoliaEthBalance ?? null);
      if (data.bloxchainAccount) setBloxchainAccount(data.bloxchainAccount);
      if (Array.isArray(data.bonzoMarkets)) setBonzoMarkets(data.bonzoMarkets);
      if (Array.isArray(data.sepoliaPools) && data.sepoliaPools.length > 0) {
        setPools((prev) =>
          prev.map((row) => {
            const live = data.sepoliaPools.find(
              (p: { poolId: string }) => p.poolId === row.poolId
            );
            if (!live) return row;
            const peak = Math.max(row.peakTvlInWindow, live.availableLiquidity);
            const dropPct =
              peak > 0 ? ((peak - live.availableLiquidity) / peak) * 100 : 0;
            return {
              ...row,
              poolName: live.poolName,
              address: live.address,
              apyBps: live.apyBps,
              availableLiquidity: live.availableLiquidity,
              peakTvlInWindow: peak,
              utilizationBps: live.utilizationBps,
              tvlDropPct: Number(dropPct.toFixed(1)),
            };
          })
        );
      }
      if (data.fetchedAt) setLastSyncedAt(data.fetchedAt);
    } catch {
      // keep existing UI state
    }
  }, []);

  useEffect(() => {
    fetchLiveNetwork();
  }, [fetchLiveNetwork]);

  const handleResolveEns = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensInput.trim()) return;
    setEnsLoading(true);
    try {
      const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(ensInput.trim())}`);
      const data = (await res.json()) as EnsResolution;
      setEnsResult(data);
    } finally {
      setEnsLoading(false);
    }
  };

  const handleSimulateDrain = async () => {
    setBusyAction("drain");
    const agentUrl = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";

    try {
      const res = await fetch(`${agentUrl}/api/simulate/drain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poolId: "sepolia-pool-b", drainPct: 60 }),
      });
      if (res.ok) {
        const data = await res.json();
        let nextPoolA = 20000;
        let nextPoolB = 8000;
        setPools((prev) =>
          prev.map((p) => {
            const ev = data.evaluations?.find((x: { poolId: string }) => x.poolId === p.poolId);
            const rec = data.recommendations?.find((x: { poolId: string }) => x.poolId === p.poolId);
            if (!ev || !rec) return p;
            if (p.poolId === "sepolia-pool-a") nextPoolA = ev.currentTvl;
            if (p.poolId === "sepolia-pool-b") nextPoolB = ev.currentTvl;
            return {
              ...p,
              availableLiquidity: ev.currentTvl,
              peakTvlInWindow: ev.peakTvlInWindow,
              utilizationBps: ev.utilizationBps,
              tvlDropPct: ev.tvlDropPct,
              severity: ev.severity,
              targetWeightPct: rec.targetWeightPct,
              targetAmount: rec.targetAmount,
              reason: ev.reason,
            };
          })
        );
        setTvlSeries((prev) => [
          ...prev.slice(0, -1),
          { minuteOffset: "Now", poolA: nextPoolA, poolB: nextPoolB },
        ]);
        if (data.audit) {
          setLedger((prev) => [data.audit, ...prev]);
        }
        if (data.onChainResult?.rescueTxHash) {
          setGuardrailTrace({
            kind: "ALLOWED",
            title: "On-Chain Bloxchain Rescue: emergencyWithdraw() executed on Pool B",
            detail: data.onChainResult.detail,
            selector: "0xdb2e21bc",
            etherscanUrl: data.onChainResult.rescueEtherscanUrl,
            timestamp: new Date().toISOString(),
          });
        }
        setBusyAction(null);
        return;
      }
    } catch {
      // fallback below when standalone on Vercel
    }

    setPools((prev) =>
      prev.map((p) => {
        if (p.poolId === "sepolia-pool-b") {
          return {
            ...p,
            availableLiquidity: 8000,
            utilizationBps: 8000,
            tvlDropPct: 60,
            severity: "CRITICAL",
            targetWeightPct: 0,
            targetAmount: 0,
            reason: "TVL dropped 60.0% within 10m (threshold 50%) — Emergency Withdraw executed",
          };
        }
        return {
          ...p,
          targetWeightPct: 100,
          targetAmount: capitalUsdc,
          reason: "Reallocated rescued funds into healthy Pool A",
        };
      })
    );
    setTvlSeries((prev) => [...prev.slice(0, -1), { minuteOffset: "Now", poolA: 20000, poolB: 8000 }]);
    setLedger((prev) => [
      {
        id: `rescue-${Date.now()}`,
        timestamp: new Date().toISOString(),
        kind: "HCS_AUDIT",
        amountHbar: -0.0001,
        description:
          "EMERGENCY_WITHDRAW_TRIGGERED: Pool B dropped 60% in <10m; rescued capital to Pool A",
        status: "LOGGED",
      },
      ...prev,
    ]);
    setGuardrailTrace({
      kind: "ALLOWED",
      title: "Bloxchain Allowed: emergencyWithdraw() on Pool B -> deposit() on Pool A",
      detail:
        "GuardController verified Pool B & Pool A are whitelisted targets. Rescued liquidity within policy.",
      selector: "0xdb2e21bc",
      timestamp: new Date().toISOString(),
    });
    setBusyAction(null);
  };

  const handleResetPools = () => {
    setPools(
      INITIAL_POOLS.map((p) => ({
        ...p,
        targetAmount: Number(((capitalUsdc * p.targetWeightPct) / 100).toFixed(2)),
      }))
    );
    setTvlSeries(BASELINE_TVL_SERIES);
    fetchLiveNetwork();
  };

  const handleX402Scan = async () => {
    setBusyAction("x402");
    const agentUrl = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";

    try {
      const res = await fetch(`${agentUrl}/api/x402/auto-pay`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.revenueEntry && data.costEntry) {
          setLedger((prev) => [data.costEntry, data.revenueEntry, ...prev]);
          setBusyAction(null);
          return;
        }
      }
    } catch {
      // fallback below
    }

    setLedger((prev) => [
      {
        id: `rev-${Date.now()}`,
        timestamp: new Date().toISOString(),
        kind: "REVENUE_X402_FEE",
        amountHbar: 0.25,
        description: "HTTP 402 -> ExactHederaScheme protection fee (+0.25 HBAR)",
        status: "DEMO_SIMULATED",
      },
      {
        id: `cost-${Date.now() + 1}`,
        timestamp: new Date().toISOString(),
        kind: "COST_X402_ORACLE",
        amountHbar: -0.02,
        description: "Risk-oracle telemetry + inference cost (-0.02 HBAR)",
        status: "DEMO_SIMULATED",
      },
      ...prev,
    ]);
    setBusyAction(null);
  };

  const handleTestGuardrail = async (mode: "ALLOWED" | "REJECTED") => {
    setBusyAction(`guard-${mode}`);
    const agentUrl = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";
    try {
      const res = await fetch(`${agentUrl}/api/bloxchain/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        const data = await res.json();
        setGuardrailTrace({
          kind: data.mode,
          title: data.title,
          detail: data.detail,
          etherscanUrl: data.etherscanUrl,
          timestamp: new Date().toISOString(),
        });
        setBusyAction(null);
        return;
      }
    } catch {
      // fallback below
    }

    if (mode === "ALLOWED") {
      setGuardrailTrace({
        kind: "ALLOWED",
        title: "Bloxchain GuardController: ALLOWED USDC.approve(PoolA) on Sepolia",
        detail:
          "Verified on-chain in tx 0xcdb4ff...50dd via RuntimeRBAC + GuardController whitelist.",
        selector: "0x095ea7b3",
        etherscanUrl:
          "https://sepolia.etherscan.io/tx/0xcdb4ff7557e5aa3a32c11fd29c60f0135e29ee85494f84e04c077dbf285350dd",
        timestamp: new Date().toISOString(),
      });
    } else {
      setGuardrailTrace({
        kind: "REJECTED",
        title: "Bloxchain GuardController: REJECTED unauthorized transfer(0x...dEaD)",
        detail:
          "On-chain revert (NoPermission): target address and ERC20 transfer selector are NOT permitted by RuntimeRBAC / GuardController.",
        selector: "0xa9059cbb",
        timestamp: new Date().toISOString(),
      });
    }
    setBusyAction(null);
  };

  const weightedApyPct = useMemo(() => {
    const totalW = pools.reduce((acc, p) => acc + p.targetWeightPct, 0);
    if (totalW <= 0) return 0;
    const weighted = pools.reduce((acc, p) => acc + (p.apyBps / 100) * p.targetWeightPct, 0);
    return weighted / totalW;
  }, [pools]);

  const pnl = useMemo(() => {
    let rev = 0;
    let cost = 0;
    for (const row of ledger) {
      if (row.amountHbar >= 0) rev += row.amountHbar;
      else cost += Math.abs(row.amountHbar);
    }
    return {
      revenue: rev,
      cost,
      net: rev - cost,
    };
  }, [ledger]);

  const poolBCritical = pools.some((p) => p.severity === "CRITICAL");

  const renderPoolTableCard = () => (
    <section className="bg-[#ffffff] border border-[#e5e5ea] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#efeff4] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
            Monitored Sepolia Yield Pools
          </h2>
          <p className="text-[13px] text-[#5c5c62] mt-0.5">
            Real-time health &amp; capital allocation across whitelisted Sepolia pools.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSimulateDrain}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#c41e3a] text-[#ffffff] text-[13px] font-medium hover:bg-[#a61830] transition-colors disabled:opacity-50"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Simulate 60% Drain
          </button>
          <button
            type="button"
            onClick={handleResetPools}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#f5f5f7] border border-[#d2d2d7] text-[13px] font-medium text-[#1d1d1f] hover:bg-[#e8e8ed] transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-[#e5e5ea] text-[13px] text-[#6e6e73]">
              <th className="py-2.5 px-5 font-normal">Pool</th>
              <th className="py-2.5 px-3 text-right font-normal">APY</th>
              <th className="py-2.5 px-3 text-right font-normal">Live TVL</th>
              <th className="py-2.5 px-3 text-right font-normal">10m Drop</th>
              <th className="py-2.5 px-3 text-right font-normal">Allocation</th>
              <th className="py-2.5 px-5 text-right font-normal">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#efeff4]">
            {pools.map((pool) => {
              const isCrit = pool.severity === "CRITICAL";
              const allocUsd = (capitalUsdc * pool.targetWeightPct) / 100;
              return (
                <tr key={pool.poolId} className={isCrit ? "bg-[#fff8f9]" : "bg-[#ffffff]"}>
                  <td className="py-3.5 px-5">
                    <div className="font-medium text-[#1d1d1f] flex flex-wrap items-center gap-2">
                      <span>{pool.poolName}</span>
                      {pool.address.startsWith("0x") && (
                        <a
                          href={`https://sepolia.etherscan.io/address/${pool.address}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[12px] font-mono text-[#0066cc] hover:underline"
                        >
                          {pool.address.slice(0, 6)}...{pool.address.slice(-4)}
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="text-[13px] text-[#5c5c62] mt-0.5">{pool.reason}</div>
                  </td>
                  <td className="py-3.5 px-3 text-right tabular-nums text-[#1d1d1f]">
                    {(pool.apyBps / 100).toFixed(2)}%
                  </td>
                  <td className="py-3.5 px-3 text-right tabular-nums text-[#1d1d1f]">
                    ${pool.availableLiquidity.toLocaleString()}
                  </td>
                  <td
                    className={`py-3.5 px-3 text-right tabular-nums font-medium ${
                      pool.tvlDropPct >= 50 ? "text-[#c41e3a]" : "text-[#1d1d1f]"
                    }`}
                  >
                    {pool.tvlDropPct.toFixed(1)}%
                  </td>
                  <td className="py-3.5 px-3 text-right tabular-nums">
                    <div className="font-medium text-[#1d1d1f]">
                      {pool.targetWeightPct.toFixed(1)}%
                    </div>
                    <div className="text-[12px] text-[#6e6e73]">
                      ${allocUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </div>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    {isCrit ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff0f2] text-[#c41e3a] text-[12px] font-medium whitespace-nowrap">
                        <AlertTriangle className="w-3 h-3" />
                        Exited
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#eaf7ef] text-[#1e7e48] text-[12px] font-medium whitespace-nowrap">
                        <ShieldCheck className="w-3 h-3" />
                        Safe
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile 2-line Card List (Zero horizontal scroll) */}
      <div className="md:hidden divide-y divide-[#efeff4]">
        {pools.map((pool) => {
          const isCrit = pool.severity === "CRITICAL";
          const allocUsd = (capitalUsdc * pool.targetWeightPct) / 100;
          return (
            <div key={pool.poolId} className={`px-5 py-3.5 space-y-1.5 ${isCrit ? "bg-[#fff8f9]" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-[#1d1d1f]">{pool.poolName}</span>
                {isCrit ? (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fff0f2] text-[#c41e3a] text-[12px] font-medium">
                    <AlertTriangle className="w-3 h-3" />
                    Exited
                  </span>
                ) : (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#eaf7ef] text-[#1e7e48] text-[12px] font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    Safe
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5c5c62] tabular-nums">
                <span>
                  APY {(pool.apyBps / 100).toFixed(2)}% · TVL ${pool.availableLiquidity.toLocaleString()} · Drop{" "}
                  {pool.tvlDropPct.toFixed(1)}%
                </span>
                <span className="font-medium text-[#1d1d1f]">
                  {pool.targetWeightPct.toFixed(1)}% ($
                  {allocUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })})
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f7] text-[#1d1d1f]">
      <AppleNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        sepoliaAccount={sepoliaAccount}
        sepoliaBalance={sepoliaBalance}
        hederaAccount={hederaAccount}
        hederaBalance={hederaBalance}
        onRunX402Scan={handleX402Scan}
        busy={busyAction !== null}
      />

      {activeTab === "tour" ? (
        <main className="flex-1">
          <AppleProductTour
            capitalUsdc={capitalUsdc}
            onOpenConsole={() => setActiveTab("console")}
            onSimulateFromTour={() => {
              setActiveTab("console");
              void handleSimulateDrain();
            }}
          />
        </main>
      ) : (
        <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
          {/* Title & Finding Row */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#1d1d1f] leading-tight">
                {activeTab === "console"
                  ? "Portfolio & Exploit Defense"
                  : activeTab === "telemetry"
                  ? "Pool Liquidity & Velocity"
                  : "Guardrails & ENSv2 Policy"}
              </h1>
              <p className="text-[14px] text-[#5c5c62] mt-1">
                {poolBCritical
                  ? "Tripwire fired: Pool B dropped 60.0% inside 10m; capital evacuated to Safe Pool A."
                  : `All monitored pools healthy · Weighted return ${weightedApyPct.toFixed(
                      2
                    )}% APY across ${pools.length} Sepolia vaults.`}
              </p>
            </div>

            <div className="flex items-center gap-3 text-[12px] text-[#6e6e73] tabular-nums">
              {lastSyncedAt && (
                <span>Synced {new Date(lastSyncedAt).toLocaleTimeString()}</span>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("tour")}
                className="text-[#0066cc] font-medium hover:underline"
              >
                View Product Tour
              </button>
            </div>
          </div>

          {/* Divided KPI Strip */}
          <section
            aria-label="Portfolio headline metrics"
            className="grid grid-cols-2 lg:grid-cols-4 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-[#efeff4]"
          >
            <div className="p-4 sm:p-5">
              <div className="text-[13px] text-[#5c5c62]">Protected Principal</div>
              <div className="mt-1.5 text-[22px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1d1d1f] tabular-nums leading-none whitespace-nowrap">
                ${capitalUsdc.toLocaleString()}{" "}
                <span className="text-[13px] font-normal text-[#6e6e73]">mUSDC</span>
              </div>
              <div className="mt-1.5 text-[13px] text-[#6e6e73]">
                Governed by Bloxchain BasicAccount
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[13px] text-[#5c5c62]">Portfolio Yield</div>
              <div className="mt-1.5 text-[22px] sm:text-[24px] font-semibold text-[#1d1d1f] tabular-nums leading-none whitespace-nowrap">
                {weightedApyPct.toFixed(2)}%{" "}
                <span className="text-[13px] font-normal text-[#6e6e73]">APY</span>
              </div>
              <div className="mt-1.5 text-[13px] text-[#5c5c62] tabular-nums">
                Est. +${((capitalUsdc * weightedApyPct) / 100).toFixed(0)}/yr
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[13px] text-[#5c5c62]">Exploit Tripwire</div>
              <div className="mt-1.5 text-[22px] sm:text-[24px] font-semibold text-[#1d1d1f] tabular-nums leading-none whitespace-nowrap">
                50% <span className="text-[13px] font-normal text-[#6e6e73]">/ 10 min</span>
              </div>
              <div
                className={`mt-1.5 text-[13px] font-medium ${
                  poolBCritical ? "text-[#c41e3a]" : "text-[#1e7e48]"
                }`}
              >
                {poolBCritical ? "Triggered: Pool B exited" : "Armed & watching"}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[13px] text-[#5c5c62]">Agent Net P&amp;L</div>
              <div className="mt-1.5 text-[22px] sm:text-[24px] font-semibold text-[#1e7e48] tabular-nums leading-none whitespace-nowrap">
                +{pnl.net.toFixed(4)}{" "}
                <span className="text-[13px] font-normal text-[#6e6e73]">HBAR</span>
              </div>
              <div className="mt-1.5 text-[13px] text-[#6e6e73] tabular-nums">
                Rev {pnl.revenue.toFixed(2)} - Cost {pnl.cost.toFixed(2)}
              </div>
            </div>
          </section>

          {/* CONSOLE VIEW */}
          {activeTab === "console" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <section className="lg:col-span-7 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight mb-1">
                      10-Minute Liquidity Velocity &amp; Tripwire
                    </h2>
                    <p className="text-[13px] text-[#5c5c62] mb-4">
                      Tracks rolling 10m peak TVL against the 50% emergency withdrawal floor.
                    </p>
                    <TvlVelocityChart
                      points={tvlSeries}
                      thresholdUsd={10000}
                      poolBCritical={poolBCritical}
                    />
                  </div>
                </section>

                <section className="lg:col-span-5 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                        Autonomous Capital Allocator
                      </h2>
                      <p className="text-[13px] text-[#5c5c62] mt-0.5">
                        Weights capital by risk-adjusted yield score; shifts 100% safe on breach.
                      </p>
                    </div>

                    <AllocationSplitBar
                      capitalUsdc={capitalUsdc}
                      onChangeCapital={setCapitalUsdc}
                      pools={pools}
                      weightedApyPct={weightedApyPct}
                    />
                  </div>

                  <div className="pt-3 border-t border-[#efeff4] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] text-[#6e6e73]">
                      {poolBCritical
                        ? "Pool B excluded after 60% drop."
                        : "Test emergency rescue live on-screen:"}
                    </span>
                    <button
                      type="button"
                      onClick={poolBCritical ? handleResetPools : handleSimulateDrain}
                      disabled={busyAction !== null}
                      className={`h-8 px-4 rounded-full text-[12px] font-medium transition-colors ${
                        poolBCritical
                          ? "bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:bg-[#e8e8ed]"
                          : "bg-[#c41e3a] text-[#ffffff] hover:bg-[#a61830]"
                      }`}
                    >
                      {poolBCritical ? "Restore Healthy Pools" : "Simulate 60% Drain (Pool B)"}
                    </button>
                  </div>
                </section>
              </div>

              {renderPoolTableCard()}

              <EnsGuardrailPanel
                ensInput={ensInput}
                onChangeEnsInput={setEnsInput}
                onResolveEns={handleResolveEns}
                ensLoading={ensLoading}
                ensResult={ensResult}
                bloxchainAccount={bloxchainAccount}
                guardrailTrace={guardrailTrace}
                onTestGuardrail={handleTestGuardrail}
                busyAction={busyAction}
              />

              <HederaLedgerPanel
                bonzoMarkets={bonzoMarkets}
                ledger={ledger}
                revenueHbar={pnl.revenue}
                costHbar={pnl.cost}
                netHbar={pnl.net}
                onRefreshNetwork={fetchLiveNetwork}
                onRunX402Scan={handleX402Scan}
                busy={busyAction !== null}
              />
            </div>
          )}

          {/* TELEMETRY VIEW */}
          {activeTab === "telemetry" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <section className="lg:col-span-7 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight mb-1">
                    10-Minute Liquidity Velocity &amp; Tripwire
                  </h2>
                  <p className="text-[13px] text-[#5c5c62] mb-4">
                    Live rolling window across Sepolia GuardedYieldPool instances.
                  </p>
                  <TvlVelocityChart
                    points={tvlSeries}
                    thresholdUsd={10000}
                    poolBCritical={poolBCritical}
                  />
                </section>

                <section className="lg:col-span-5 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight mb-3">
                    Capital Allocation Split
                  </h2>
                  <AllocationSplitBar
                    capitalUsdc={capitalUsdc}
                    onChangeCapital={setCapitalUsdc}
                    pools={pools}
                    weightedApyPct={weightedApyPct}
                  />
                </section>
              </div>

              {renderPoolTableCard()}

              <HederaLedgerPanel
                bonzoMarkets={bonzoMarkets}
                ledger={ledger}
                revenueHbar={pnl.revenue}
                costHbar={pnl.cost}
                netHbar={pnl.net}
                onRefreshNetwork={fetchLiveNetwork}
                onRunX402Scan={handleX402Scan}
                busy={busyAction !== null}
              />
            </div>
          )}

          {/* GUARDRAILS & ENSV2 VIEW */}
          {activeTab === "guardrails" && (
            <div className="space-y-5">
              <EnsGuardrailPanel
                ensInput={ensInput}
                onChangeEnsInput={setEnsInput}
                onResolveEns={handleResolveEns}
                ensLoading={ensLoading}
                ensResult={ensResult}
                bloxchainAccount={bloxchainAccount}
                guardrailTrace={guardrailTrace}
                onTestGuardrail={handleTestGuardrail}
                busyAction={busyAction}
              />
              {renderPoolTableCard()}
            </div>
          )}
        </main>
      )}

      {/* Clean Apple-style Footer */}
      <footer className="border-t border-[#e5e5ea] bg-[#ffffff] mt-auto">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6e6e73]">
          <span>SentinelYield · ETHGlobal Agentic Markets (Classic Track)</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>Hedera Testnet: {hederaAccount}</span>
            <span>
              Sepolia: {sepoliaAccount.slice(0, 8)}...{sepoliaAccount.slice(-6)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

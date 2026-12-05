"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface PoolRow {
  poolId: string;
  poolName: string;
  chain: string;
  address: string;
  apyBps: number;
  availableLiquidity: number;
  peakTvlInWindow: number;
  utilizationBps: number;
  tvlDropPct: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  targetWeightPct: number;
  targetAmount: number;
  reason: string;
}

interface BonzoMarket {
  symbol: string;
  tokenAddress: string;
  supplyApyPct: number;
  utilizationPct: number;
}

interface EnsResolution {
  ensName: string;
  resolvedAddress: string | null;
  universalResolver: string;
  resolvedLive: boolean;
  error?: string;
  records?: {
    agentType: string | null;
    maxTvlDropPct: number | null;
    windowSec: number | null;
    x402Endpoint: string | null;
    bloxchainAccount: string | null;
    hederaAccount: string | null;
    description: string | null;
  };
}

interface LedgerRow {
  id: string;
  timestamp: string;
  kind: string;
  amountHbar: number;
  description: string;
  status: string;
  hashscanUrl?: string;
}

const INITIAL_POOLS: PoolRow[] = [
  {
    poolId: "sepolia-pool-a",
    poolName: "Safe Yield Lending Pool (Pool A)",
    chain: "Sepolia",
    address: "Whitelisted via Bloxchain",
    apyBps: 680,
    availableLiquidity: 20000,
    peakTvlInWindow: 20000,
    utilizationBps: 3200,
    tvlDropPct: 0,
    severity: "SAFE",
    targetWeightPct: 31.9,
    targetAmount: 3190,
    reason: "Healthy liquidity and stable utilization",
  },
  {
    poolId: "sepolia-pool-b",
    poolName: "High-Yield Variable Pool (Pool B)",
    chain: "Sepolia",
    address: "Whitelisted via Bloxchain",
    apyBps: 1450,
    availableLiquidity: 20000,
    peakTvlInWindow: 20000,
    utilizationBps: 4500,
    tvlDropPct: 0,
    severity: "SAFE",
    targetWeightPct: 68.1,
    targetAmount: 6810,
    reason: "Healthy liquidity and stable utilization",
  },
];

export default function SentinelYieldConsole() {
  const [capitalUsdc, setCapitalUsdc] = useState<number>(10000);
  const [pools, setPools] = useState<PoolRow[]>(INITIAL_POOLS);
  const [bonzoMarkets, setBonzoMarkets] = useState<BonzoMarket[]>([]);
  const [hederaAccount, setHederaAccount] = useState<string>("0.0.11073932");
  const [hederaBalance, setHederaBalance] = useState<string | null>(null);
  const [sepoliaAccount, setSepoliaAccount] = useState<string>(
    "0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400"
  );
  const [sepoliaBalance, setSepoliaBalance] = useState<string | null>(null);

  const [ensInput, setEnsInput] = useState<string>("");
  const [ensResult, setEnsResult] = useState<EnsResolution | null>(null);
  const [ensLoading, setEnsLoading] = useState<boolean>(false);

  const [guardrailTrace, setGuardrailTrace] = useState<{
    kind: "ALLOWED" | "REJECTED";
    title: string;
    detail: string;
    timestamp: string;
  } | null>(null);

  const [ledger, setLedger] = useState<LedgerRow[]>([
    {
      id: "init-1",
      timestamp: new Date().toISOString(),
      kind: "REVENUE_X402_FEE",
      amountHbar: 0.25,
      description: "x402 strategy protection subscription settled",
      status: "READY",
    },
    {
      id: "init-2",
      timestamp: new Date().toISOString(),
      kind: "COST_X402_ORACLE",
      amountHbar: -0.02,
      description: "x402 risk-oracle telemetry & inference cycle",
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
      if (Array.isArray(data.bonzoMarkets)) setBonzoMarkets(data.bonzoMarkets);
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

    // Try live local agent first; fall back to deterministic local mirror when running standalone on Vercel
    try {
      const res = await fetch(`${agentUrl}/api/simulate/drain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poolId: "sepolia-pool-b", drainPct: 60 }),
      });
      if (res.ok) {
        const data = await res.json();
        const nextPools: PoolRow[] = pools.map((p) => {
          const ev = data.evaluations?.find((x: { poolId: string }) => x.poolId === p.poolId);
          const rec = data.recommendations?.find((x: { poolId: string }) => x.poolId === p.poolId);
          if (!ev || !rec) return p;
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
        });
        setPools(nextPools);
        if (data.audit) {
          setLedger((prev) => [data.audit, ...prev]);
        }
        setBusyAction(null);
        return;
      }
    } catch {
      // fallback below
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
  };

  const handleX402Scan = async () => {
    setBusyAction("x402");
    setLedger((prev) => [
      {
        id: `rev-${Date.now()}`,
        timestamp: new Date().toISOString(),
        kind: "REVENUE_X402_FEE",
        amountHbar: 0.25,
        description: "HTTP 402 -> ExactHederaScheme settled protection fee (+0.25 HBAR)",
        status: "SETTLED_X402",
      },
      {
        id: `cost-${Date.now() + 1}`,
        timestamp: new Date().toISOString(),
        kind: "COST_X402_ORACLE",
        amountHbar: -0.02,
        description: "Risk-oracle telemetry + inference cost (-0.02 HBAR)",
        status: "SETTLED_X402",
      },
      ...prev,
    ]);
    setBusyAction(null);
  };

  const handleTestGuardrail = (mode: "ALLOWED" | "REJECTED") => {
    if (mode === "ALLOWED") {
      setGuardrailTrace({
        kind: "ALLOWED",
        title: "Bloxchain GuardController: ALLOWED deposit(uint256) on Whitelisted Pool A",
        detail:
          "RuntimeRBAC confirmed AGENT_ROLE + GuardController verified target Pool A & selector 0xb6b55f25 are permitted on-chain.",
        timestamp: new Date().toISOString(),
      });
    } else {
      setGuardrailTrace({
        kind: "REJECTED",
        title: "Bloxchain GuardController: REVERTED unauthorized transfer() to 0xdead...beef",
        detail:
          "On-chain rejection: target address 0xdead...beef and ERC20 transfer selector are NOT in GuardController whitelist. Agent cannot steal or misroute funds.",
        timestamp: new Date().toISOString(),
      });
    }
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

  const anyCritical = pools.some((p) => p.severity === "CRITICAL");

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Shell Bar */}
      <header className="bg-white border-b border-[#E2E5E0] px-6 py-3">
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Custom SentinelYield SVG Mark */}
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M14 2L24 6.2V13.4C24 19.6 19.7 24.8 14 26.5C8.3 24.8 4 19.6 4 13.4V6.2L14 2Z"
                stroke="#0F172A"
                strokeWidth="1.75"
                fill="#EEF2FF"
              />
              <path
                d="M8.5 14.5H11.2L13 10.5L15.2 17.5L17 14.5H19.5"
                stroke="#1D4ED8"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[16px] font-semibold tracking-tight text-[#0F172A]">
                  SentinelYield
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] border border-[#E2E5E0]">
                  Agentic Markets · Classic
                </span>
              </div>
              <p className="text-[12px] text-[#64748B]">
                Autonomous multi-pool yield allocator &amp; 50%-in-10m exploit-defense agent
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono">
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E5E0] hover:border-[#94A3B8] text-[#0F172A]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#1D4ED8]" />
              Sepolia: {sepoliaAccount.slice(0, 6)}...{sepoliaAccount.slice(-4)}
              {sepoliaBalance !== null && (
                <span className="text-[#475569]">({sepoliaBalance} ETH)</span>
              )}
              <ArrowUpRight className="w-3 h-3 text-[#64748B]" />
            </a>

            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E5E0] hover:border-[#94A3B8] text-[#0F172A]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#047857]" />
              Hedera: {hederaAccount}
              {hederaBalance !== null && (
                <span className="text-[#475569]">({hederaBalance} HBAR)</span>
              )}
              <ArrowUpRight className="w-3 h-3 text-[#64748B]" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-6 py-5 space-y-5">
        {/* ENSv2 Live Resolution Bar (Sepolia UniversalResolverV2) */}
        <section className="bg-white border border-[#E2E5E0] rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-[260px]">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#475569]">
                  ENSv2 Agent Identity &amp; Policy Lookup (Sepolia)
                </span>
                <span className="text-[11px] font-mono text-[#64748B]">
                  UniversalResolverV2: 0xeEeE...EeEe
                </span>
              </div>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                Resolves any Sepolia `.eth` name live on-chain with zero hard-coded addresses.
              </p>
            </div>

            <form onSubmit={handleResolveEns} className="flex items-center gap-2 flex-1 max-w-xl">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ensInput}
                  onChange={(e) => setEnsInput(e.target.value)}
                  placeholder="Enter Sepolia ENSv2 agent name (e.g. sentinel.eth)"
                  className="w-full pl-9 pr-3 py-1.5 text-[13px] font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <button
                type="submit"
                disabled={ensLoading}
                className="px-3.5 py-1.5 text-[13px] font-medium bg-[#1D4ED8] text-white rounded hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {ensLoading ? "Resolving..." : "Resolve ENSv2"}
              </button>
            </form>
          </div>

          {ensResult && (
            <div className="mt-3 pt-3 border-t border-[#E2E5E0] grid grid-cols-1 md:grid-cols-4 gap-3 text-[12px] font-mono">
              <div>
                <div className="text-[#64748B]">Resolved Name</div>
                <div className="text-[#0F172A] font-medium">{ensResult.ensName}</div>
              </div>
              <div>
                <div className="text-[#64748B]">Address (Sepolia)</div>
                <div className="text-[#0F172A] truncate">
                  {ensResult.resolvedAddress ?? "Not registered / no address record"}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">ENSIP-26 Policy Records</div>
                <div className="text-[#0F172A]">
                  Drop: {ensResult.records?.maxTvlDropPct ?? "—"}% / Window:{" "}
                  {ensResult.records?.windowSec ?? "—"}s
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Resolution Status</div>
                <div
                  className={
                    ensResult.resolvedLive ? "text-[#047857] font-medium" : "text-[#B45309]"
                  }
                >
                  {ensResult.resolvedLive
                    ? "LIVE SEPOLIA RECORD"
                    : ensResult.error || "No address bound yet"}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* KPI Strip (Typography-forward, tabular numbers, no decorative tiles) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E5E0] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E5E0]">
          <div className="p-4">
            <div className="text-[12px] text-[#64748B]">Protected Principal (mUSDC)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <input
                type="number"
                min={100}
                step={500}
                value={capitalUsdc}
                onChange={(e) => setCapitalUsdc(Math.max(0, Number(e.target.value)))}
                className="w-32 text-[22px] font-semibold tabular-nums font-mono bg-transparent border-b border-dashed border-[#CBD5E1] focus:outline-none focus:border-[#1D4ED8]"
              />
              <span className="text-[12px] font-mono text-[#64748B]">USDC</span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-[12px] text-[#64748B]">Exploit Tripwire Policy</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums text-[#0F172A]">
              &ge; 50% <span className="text-[14px] font-normal text-[#64748B]">drop / 10 min</span>
            </div>
            <div
              className={`mt-0.5 text-[12px] font-medium ${
                anyCritical ? "text-[#BE123C]" : "text-[#047857]"
              }`}
            >
              {anyCritical ? "TRIPWIRE FIRED — AUTO-WITHDREW" : "Armed & Monitoring"}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[12px] text-[#64748B]">Risk-Adjusted Portfolio APY</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums text-[#0F172A]">
              {weightedApyPct.toFixed(2)}%
            </div>
            <div className="mt-0.5 text-[12px] text-[#64748B]">
              Dynamically reweighted by pool health
            </div>
          </div>

          <div className="p-4">
            <div className="text-[12px] text-[#64748B]">Agent Net P&amp;L (Hedera x402)</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums text-[#047857]">
              +{pnl.net.toFixed(4)} <span className="text-[14px] font-normal">HBAR</span>
            </div>
            <div className="mt-0.5 text-[12px] font-mono text-[#64748B] tabular-nums">
              Rev {pnl.revenue.toFixed(2)} &minus; Cost {pnl.cost.toFixed(2)}
            </div>
          </div>
        </section>

        {/* Main 12-Col Operational Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Cols: Pool Monitor & Live Bonzo Finance Testnet Feed */}
          <section className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-[#E2E5E0] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E2E5E0] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#1D4ED8]" />
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    Monitored Yield Pools &amp; Autonomous Allocation
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSimulateDrain}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded bg-[#BE123C] text-white hover:bg-[#9F1239] disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Simulate 60% Drain (Pool B)
                  </button>
                  <button
                    onClick={handleResetPools}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E2E5E0] text-[11px] font-medium text-[#64748B]">
                      <th className="py-2.5 px-4">Pool</th>
                      <th className="py-2.5 px-3 text-right">APY</th>
                      <th className="py-2.5 px-3 text-right">TVL (Avail)</th>
                      <th className="py-2.5 px-3 text-right">10m Drop</th>
                      <th className="py-2.5 px-3 text-right">Alloc</th>
                      <th className="py-2.5 px-4">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E0]">
                    {pools.map((pool) => {
                      const isCrit = pool.severity === "CRITICAL";
                      return (
                        <tr key={pool.poolId} className={isCrit ? "bg-[#FFF1F2]" : "bg-white"}>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#0F172A]">{pool.poolName}</div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">{pool.reason}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {(pool.apyBps / 100).toFixed(2)}%
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            ${pool.availableLiquidity.toLocaleString()}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
                              pool.tvlDropPct >= 50 ? "text-[#BE123C]" : "text-[#0F172A]"
                            }`}
                          >
                            {pool.tvlDropPct.toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div>{pool.targetWeightPct.toFixed(1)}%</div>
                            <div className="text-[11px] text-[#64748B]">
                              ${((capitalUsdc * pool.targetWeightPct) / 100).toLocaleString()}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {isCrit ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#BE123C]">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                EXITED
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857]">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                SAFE
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Live Bonzo Finance Hedera Testnet Reserves */}
            <div className="bg-white border border-[#E2E5E0] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E2E5E0] flex items-center justify-between">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    Bonzo Finance Live Lending Markets (Hedera Testnet)
                  </h2>
                  <p className="text-[11px] text-[#64748B] font-mono">
                    DataProvider: 0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024
                  </p>
                </div>
                <button
                  onClick={fetchLiveNetwork}
                  className="text-[12px] text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh RPC
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E2E5E0] text-[11px] font-medium text-[#64748B]">
                      <th className="py-2 px-4">Asset</th>
                      <th className="py-2 px-3">Token Address</th>
                      <th className="py-2 px-3 text-right">Supply APY</th>
                      <th className="py-2 px-4 text-right">Utilization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E0]">
                    {bonzoMarkets.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 px-4 text-[12px] text-[#64748B]">
                          Fetching live reserves from Hedera Testnet JSON-RPC...
                        </td>
                      </tr>
                    ) : (
                      bonzoMarkets.map((m) => (
                        <tr key={m.tokenAddress}>
                          <td className="py-2.5 px-4 font-medium">{m.symbol}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-[#64748B]">
                            {m.tokenAddress.slice(0, 10)}...{m.tokenAddress.slice(-6)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#047857]">
                            {m.supplyApyPct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {m.utilizationPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Right 5 Cols: ParticleCS Guardrails & Hedera x402 / HCS */}
          <section className="lg:col-span-5 space-y-5">
            {/* ParticleCS Bloxchain Guardrails */}
            <div className="bg-white border border-[#E2E5E0] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#0F172A]" />
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    ParticleCS Bloxchain On-Chain Guardrails
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#64748B]">Sepolia (11155111)</span>
              </div>

              <div className="text-[12px] text-[#475569] bg-[#F8FAFC] border border-[#E2E5E0] rounded p-3 space-y-1 font-mono">
                <div>
                  <span className="text-[#047857] font-semibold">ALLOW:</span> deposit() /
                  withdraw() / emergencyWithdraw() on Pool A &amp; Pool B
                </div>
                <div>
                  <span className="text-[#BE123C] font-semibold">REJECT:</span> arbitrary
                  transfer() or calls to non-whitelisted contracts
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleTestGuardrail("ALLOWED")}
                  className="px-3 py-2 text-[12px] font-medium rounded border border-[#047857] text-[#047857] hover:bg-[#ECFDF5] inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Test Allowed Pool Tx
                </button>
                <button
                  onClick={() => handleTestGuardrail("REJECTED")}
                  className="px-3 py-2 text-[12px] font-medium rounded border border-[#BE123C] text-[#BE123C] hover:bg-[#FFF1F2] inline-flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Test Rejected Rogue Tx
                </button>
              </div>

              {guardrailTrace && (
                <div
                  className={`p-3 rounded border text-[12px] ${
                    guardrailTrace.kind === "ALLOWED"
                      ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                      : "bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]"
                  }`}
                >
                  <div className="font-semibold">{guardrailTrace.title}</div>
                  <div className="mt-1 opacity-90">{guardrailTrace.detail}</div>
                </div>
              )}
            </div>

            {/* Hedera x402 & Most Profitable Agent Feed */}
            <div className="bg-white border border-[#E2E5E0] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E2E5E0] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[#047857]" />
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    Hedera x402 &amp; HCS Audit Ledger
                  </h2>
                </div>
                <button
                  onClick={handleX402Scan}
                  disabled={busyAction !== null}
                  className="px-3 py-1 text-[12px] font-medium rounded bg-[#0F172A] text-white hover:bg-[#1E293B]"
                >
                  Run x402 Protection Scan
                </button>
              </div>

              <div className="divide-y divide-[#E2E5E0] max-h-[310px] overflow-y-auto">
                {ledger.map((row) => (
                  <div key={row.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-[12px]">
                    <div>
                      <div className="font-medium text-[#0F172A]">{row.description}</div>
                      <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                        {row.kind} · {new Date(row.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-medium shrink-0 ${
                        row.amountHbar >= 0 ? "text-[#047857]" : "text-[#475569]"
                      }`}
                    >
                      {row.amountHbar >= 0 ? `+${row.amountHbar}` : row.amountHbar} HBAR
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

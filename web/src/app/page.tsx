"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Lock,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

function getEthereumProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  return eth ?? null;
}

async function waitForEvmReceipt(eth: Eip1193Provider, txHash: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const receipt = (await eth.request({
      method: "eth_getTransactionReceipt",
      params: [txHash],
    })) as { status?: string } | null;
    if (receipt) {
      if (receipt.status === "0x0") {
        throw new Error(`Transaction reverted on-chain: ${txHash}`);
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Timed out waiting for Sepolia confirmation of ${txHash}`);
}

interface LivePool {
  poolId: string;
  poolName: string;
  protocol: string;
  symbol: string;
  chain: string;
  address: string;
  tokenAddress: string;
  aTokenAddress?: string;
  decimals: number;
  isActive: boolean;
  isFrozen: boolean;
  stakeSupported: boolean;
  userStaked: number;
  availableLiquidity: number;
  totalAssets: number;
  utilizationBps: number;
  apyBps: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  withdrawPct?: 0 | 50 | 100;
  blacklisted?: boolean;
  triggeredGuards?: string[];
  riskAdjustedScore: number;
  reason: string;
  peakTvlInWindow?: number;
  tvlDropPct?: number;
}

interface MonitorEvent {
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

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";

function formatCompact(num: number): string {
  if (!Number.isFinite(num)) return "0";
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(2)}K`;
  if (num >= 1) return num.toFixed(2);
  if (num > 0) return num.toFixed(4);
  return "0.00";
}

export default function SentinelYieldConsole() {
  const [pools, setPools] = useState<LivePool[]>([]);
  const [loadingPools, setLoadingPools] = useState<boolean>(true);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [agentOnline, setAgentOnline] = useState<boolean>(false);

  const [hederaAccount, setHederaAccount] = useState<string>(
    process.env.NEXT_PUBLIC_HEDERA_ACCOUNT_ID || ""
  );
  const [hederaBalance, setHederaBalance] = useState<string | null>(null);
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);
  const [sepoliaAccount, setSepoliaAccount] = useState<string>(
    process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT || ""
  );
  const [sepoliaBalance, setSepoliaBalance] = useState<string | null>(null);
  const [bloxchainAccount, setBloxchainAccount] = useState<string>(
    process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT || ""
  );
  const [enableAutoExitGuard, setEnableAutoExitGuard] = useState<boolean>(true);

  const [protocolFilter, setProtocolFilter] = useState<string>("ALL");
  const [healthFilter, setHealthFilter] = useState<"ALL" | "SAFE" | "CRITICAL">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [stakeAmount, setStakeAmount] = useState<string>("250");
  const [monitorEvents, setMonitorEvents] = useState<MonitorEvent[]>([]);
  const [scanCount, setScanCount] = useState<number>(0);

  const [actionBanner, setActionBanner] = useState<{
    tone: "success" | "error" | "info";
    title: string;
    detail: string;
    etherscanUrl?: string;
    hashscanUrl?: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [guardrailTrace, setGuardrailTrace] = useState<{
    kind: "ALLOWED" | "REJECTED";
    title: string;
    detail: string;
    etherscanUrl?: string;
    timestamp: string;
  } | null>(null);

  const [ensInput, setEnsInput] = useState<string>(
    process.env.NEXT_PUBLIC_AGENT_ENS_NAME || ""
  );
  const [ensResult, setEnsResult] = useState<EnsResolution | null>(null);
  const [ensLoading, setEnsLoading] = useState<boolean>(false);

  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [pnlSummary, setPnlSummary] = useState<{
    totalRevenueHbar: number;
    totalCostHbar: number;
    netProfitHbar: number;
    isProfitable: boolean;
  } | null>(null);

  const applyAgentState = useCallback((agentData: Record<string, unknown>) => {
    const discovery = agentData.discovery as {
      discoveredAtMs?: number;
      callerAddress?: string | null;
      agentSepoliaAddress?: string | null;
      agentSepoliaEthBalance?: string | null;
      agentHederaAccountId?: string | null;
      agentHederaHbarBalance?: string | null;
      pools?: Array<Record<string, unknown>>;
    };
    const evaluations = Array.isArray(agentData.evaluations)
      ? (agentData.evaluations as Array<{
          poolId: string;
          severity: "SAFE" | "WARNING" | "CRITICAL";
          withdrawPct?: 0 | 50 | 100;
          blacklisted?: boolean;
          triggeredGuards?: string[];
          reason: string;
          peakTvlInWindow: number;
          tvlDropPct: number;
          riskAdjustedScore: number;
        }>)
      : [];
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));

    if (discovery?.agentHederaAccountId) setHederaAccount(discovery.agentHederaAccountId);
    if (discovery?.agentHederaHbarBalance !== undefined) {
      setHederaBalance(discovery.agentHederaHbarBalance);
    }
    const resolvedSepoliaAddr = discovery?.callerAddress || discovery?.agentSepoliaAddress;
    if (resolvedSepoliaAddr) setSepoliaAccount(resolvedSepoliaAddr);
    if (discovery?.agentSepoliaEthBalance !== undefined) {
      setSepoliaBalance(discovery.agentSepoliaEthBalance);
    }
    if (discovery?.discoveredAtMs) setLastUpdatedMs(discovery.discoveredAtMs);

    if (Array.isArray(discovery?.pools)) {
      const merged: LivePool[] = discovery.pools.map((raw) => {
        const poolId = String(raw.poolId || "");
        const ev = evalMap.get(poolId);
        return {
          poolId,
          poolName: String(raw.poolName || ""),
          protocol: String(raw.protocol || "Protocol"),
          symbol: String(raw.symbol || ""),
          chain: String(raw.chain || "sepolia"),
          address: String(raw.address || ""),
          tokenAddress: String(raw.tokenAddress || ""),
          aTokenAddress: raw.aTokenAddress ? String(raw.aTokenAddress) : undefined,
          decimals: Number(raw.decimals ?? 18),
          isActive: Boolean(raw.isActive ?? true),
          isFrozen: Boolean(raw.isFrozen ?? false),
          stakeSupported: Boolean(raw.stakeSupported ?? false),
          userStaked: Number(raw.userStaked ?? 0),
          availableLiquidity: Number(raw.availableLiquidity ?? 0),
          totalAssets: Number(raw.totalAssets ?? 0),
          utilizationBps: Number(raw.utilizationBps ?? 0),
          apyBps: Number(raw.apyBps ?? 0),
          severity: ev?.severity ?? "SAFE",
          withdrawPct: ev?.withdrawPct ?? 0,
          blacklisted: Boolean(ev?.blacklisted),
          triggeredGuards: ev?.triggeredGuards ?? [],
          riskAdjustedScore: ev?.riskAdjustedScore ?? 0,
          reason: ev?.reason ?? "Healthy liquidity & utilization",
          peakTvlInWindow: ev?.peakTvlInWindow,
          tvlDropPct: ev?.tvlDropPct ?? 0,
        };
      });
      setPools(merged);
    }

    const mon = agentData.monitor as {
      scanCount?: number;
      events?: MonitorEvent[];
    };
    if (typeof mon?.scanCount === "number") setScanCount(mon.scanCount);
    if (Array.isArray(mon?.events)) setMonitorEvents(mon.events);
  }, []);

  const activeCaller = connectedWallet || (sepoliaAccount ? sepoliaAccount : "");

  const syncLivePools = useCallback(
    async (forceAgentScan = false, callerOverride?: string) => {
      const targetCaller = callerOverride ?? activeCaller;
      const callerQuery = targetCaller ? `&caller=${encodeURIComponent(targetCaller)}` : "";
      const liveQuery = targetCaller ? `?caller=${encodeURIComponent(targetCaller)}` : "";

      try {
        const agentEndpoint = forceAgentScan
          ? `${AGENT_URL}/api/monitor/scan`
          : `${AGENT_URL}/api/pools/discover?fresh=1${callerQuery}`;
        const agentRes = await fetch(agentEndpoint, {
          method: forceAgentScan ? "POST" : "GET",
          headers: forceAgentScan ? { "Content-Type": "application/json" } : undefined,
          body: forceAgentScan
            ? JSON.stringify({
                reason: "User triggered live scan",
                callerAddress: targetCaller || undefined,
              })
            : undefined,
        });
        if (agentRes.ok) {
          const agentJson = (await agentRes.json()) as Record<string, unknown>;
          setAgentOnline(true);
          applyAgentState(agentJson);
          setLoadingPools(false);
          return;
        }
      } catch {
        setAgentOnline(false);
      }

      // Direct Next.js server-side RPC + ENSv2 discovery (no local agent required)
      try {
        const res = await fetch(`/api/network/live${liveQuery}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.hederaAccount) setHederaAccount(data.hederaAccount);
        setHederaBalance(data.hederaHbarBalance ?? null);
        if (data.sepoliaAccount) setSepoliaAccount(data.sepoliaAccount);
        setSepoliaBalance(data.sepoliaEthBalance ?? null);
        if (data.bloxchainAccount) setBloxchainAccount(data.bloxchainAccount);
        if (data.discoveredAtMs) setLastUpdatedMs(data.discoveredAtMs);
        if (Array.isArray(data.pools)) setPools(data.pools);
      } finally {
        setLoadingPools(false);
      }
    },
    [applyAgentState, activeCaller]
  );

  const connectBrowserWallet = async () => {
    const eth = getEthereumProvider();
    if (!eth) {
      setActionBanner({
        tone: "error",
        title: "No EVM Wallet Detected",
        detail: "Install MetaMask or another EIP-1193 wallet extension to stake directly from your own address.",
      });
      return;
    }
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      if (!accounts || accounts.length === 0) return;
      try {
        await eth.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: "0xaa36a7" }],
        });
      } catch {
        // user can confirm network switch manually
      }
      const selected = accounts[0];
      setConnectedWallet(selected);
      setSepoliaAccount(selected);
      if (agentOnline) {
        await fetch(`${AGENT_URL}/api/monitor/watch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callerAddress: selected }),
        }).catch(() => undefined);
      }
      await syncLivePools(true, selected);
      setActionBanner({
        tone: "info",
        title: `Caller Wallet Connected (${selected.slice(0, 6)}...${selected.slice(-4)})`,
        detail:
          "Staking, withdrawals, and the 25s real-time anomaly monitor now track your connected wallet's live positions.",
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Wallet Connection Cancelled",
        detail: err instanceof Error ? err.message : "Failed to connect MetaMask",
      });
    }
  };

  const fetchPnlLedger = useCallback(async () => {
    try {
      const res = await fetch(`${AGENT_URL}/api/hedera/pnl`);
      if (!res.ok) return;
      const data = await res.json();
      setPnlSummary({
        totalRevenueHbar: Number(data.totalRevenueHbar ?? 0),
        totalCostHbar: Number(data.totalCostHbar ?? 0),
        netProfitHbar: Number(data.netProfitHbar ?? 0),
        isProfitable: Boolean(data.isProfitable),
      });
      const rows = Array.isArray(data.entries)
        ? data.entries
        : Array.isArray(data.ledger)
          ? data.ledger
          : [];
      setLedger(rows);
    } catch {
      // Agent offline on hosted demo
    }
  }, []);

  useEffect(() => {
    void syncLivePools(false);
    void fetchPnlLedger();
    const interval = setInterval(() => {
      void syncLivePools(false);
      void fetchPnlLedger();
    }, 20_000);
    return () => clearInterval(interval);
  }, [syncLivePools, fetchPnlLedger]);

  const bestStakeablePool = useMemo(() => {
    const candidates = pools
      .filter((p) => p.severity !== "CRITICAL" && p.stakeSupported && p.availableLiquidity > 0)
      .sort((a, b) => {
        if (b.riskAdjustedScore !== a.riskAdjustedScore) {
          return b.riskAdjustedScore - a.riskAdjustedScore;
        }
        return b.apyBps - a.apyBps;
      });
    return candidates[0] ?? null;
  }, [pools]);

  const stakedPools = useMemo(() => pools.filter((p) => p.userStaked > 0), [pools]);

  const criticalPools = useMemo(() => pools.filter((p) => p.severity === "CRITICAL"), [pools]);

  const filteredPools = useMemo(() => {
    return pools
      .filter((p) => (protocolFilter === "ALL" ? true : p.protocol === protocolFilter))
      .filter((p) => (healthFilter === "ALL" ? true : p.severity === healthFilter))
      .filter((p) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return (
          p.poolName.toLowerCase().includes(q) ||
          p.protocol.toLowerCase().includes(q) ||
          p.symbol.toLowerCase().includes(q) ||
          p.chain.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.userStaked > 0 !== a.userStaked > 0) return b.userStaked - a.userStaked;
        if (b.riskAdjustedScore !== a.riskAdjustedScore) {
          return b.riskAdjustedScore - a.riskAdjustedScore;
        }
        return b.apyBps - a.apyBps;
      });
  }, [pools, protocolFilter, healthFilter, searchQuery]);

  const handleStakePool = async (poolId?: string) => {
    setBusyAction(poolId ? `stake-${poolId}` : "stake-auto");
    setActionBanner(null);
    const amount = Number(stakeAmount);

    try {
      // If user connected their own browser wallet, prepare unsigned Sepolia txs and let caller sign directly!
      if (connectedWallet) {
        const eth = getEthereumProvider();
        if (!eth) throw new Error("Connected wallet provider missing.");

        const prepRes = await fetch(`${AGENT_URL}/api/stake/prepare`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            callerAddress: connectedWallet,
            poolId,
            amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
            enableAutoExitGuard,
          }),
        });
        const prep = await prepRes.json();
        if (!prepRes.ok) {
          setActionBanner({
            tone: "error",
            title: "On-Chain Stake Blocked / Failed",
            detail: prep.error || "Unable to prepare caller stake transaction",
          });
          return;
        }

        let lastTxHash: string | undefined;
        for (const reqItem of prep.txRequests as Array<{
          step: string;
          label: string;
          to: string;
          data: string;
          valueHex: string;
        }>) {
          setActionBanner({
            tone: "info",
            title: `Wallet Signature Needed (${reqItem.step})`,
            detail: reqItem.label,
          });
          const txHash = (await eth.request({
            method: "eth_sendTransaction",
            params: [
              {
                from: connectedWallet,
                to: reqItem.to,
                data: reqItem.data,
                value: reqItem.valueHex,
              },
            ],
          })) as string;
          await waitForEvmReceipt(eth, txHash);
          lastTxHash = txHash;
        }

        await syncLivePools(true, connectedWallet);
        setActionBanner({
          tone: "success",
          title: `Caller ${connectedWallet.slice(0, 6)}...${connectedWallet.slice(-4)} staked ${prep.amountStaked} ${prep.symbol} in ${prep.poolName}`,
          detail: `${prep.selectionRationale}.${enableAutoExitGuard ? " Autonomous anomaly auto-exit allowance authorized." : ""}`,
          etherscanUrl: lastTxHash ? `https://sepolia.etherscan.io/tx/${lastTxHash}` : undefined,
        });
        return;
      }

      // Otherwise execute via agent signer / relayer (ENSv2-resolved account)
      const res = await fetch(`${AGENT_URL}/api/stake/auto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poolId,
          amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "On-Chain Stake Blocked / Failed",
          detail: data.error || "Unable to stake on-chain",
        });
        return;
      }
      if (data.state) applyAgentState(data.state);
      setActionBanner({
        tone: "success",
        title: `Staked ${data.stakeResult.amountStaked} ${data.stakeResult.symbol} in ${data.stakeResult.poolName}`,
        detail: `${data.selectionRationale}. Updated on-chain aToken balance: ${data.stakeResult.updatedStakedBalance.toFixed(4)} ${data.stakeResult.symbol}.`,
        etherscanUrl: data.stakeResult.etherscanUrl,
        hashscanUrl: data.audit?.hashscanUrl,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Stake Transaction Failed",
        detail: err instanceof Error ? err.message : "Agent connection failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleWithdrawPool = async (poolId?: string) => {
    setBusyAction(poolId ? `withdraw-${poolId}` : "withdraw-all");
    setActionBanner(null);
    try {
      if (connectedWallet) {
        const eth = getEthereumProvider();
        if (!eth) throw new Error("Connected wallet provider missing.");
        const prepRes = await fetch(`${AGENT_URL}/api/withdraw/prepare`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callerAddress: connectedWallet, poolId }),
        });
        const prep = await prepRes.json();
        if (!prepRes.ok || !prep.txRequest) {
          setActionBanner({
            tone: "error",
            title: "On-Chain Withdraw Failed",
            detail: prep.error || "Unable to prepare caller withdraw",
          });
          return;
        }
        const txHash = (await eth.request({
          method: "eth_sendTransaction",
          params: [
            {
              from: connectedWallet,
              to: prep.txRequest.to,
              data: prep.txRequest.data,
              value: prep.txRequest.valueHex,
            },
          ],
        })) as string;
        await waitForEvmReceipt(eth, txHash);
        await syncLivePools(true, connectedWallet);
        setActionBanner({
          tone: "success",
          title: `Withdrew ${prep.stakedAmount.toFixed(4)} ${prep.symbol} to ${connectedWallet.slice(0, 6)}...${connectedWallet.slice(-4)}`,
          detail: prep.txRequest.label,
          etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        });
        return;
      }

      const res = await fetch(`${AGENT_URL}/api/stake/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poolId, callerAddress: activeCaller || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "On-Chain Withdraw Failed",
          detail: data.error || "Withdraw reverted",
        });
        return;
      }
      if (data.state) applyAgentState(data.state);
      const first = data.withdrawals?.[0];
      if (first) {
        setActionBanner({
          tone: "success",
          title: `Withdrew ${first.amountWithdrawn.toFixed(4)} ${first.symbol} from ${first.poolName}`,
          detail: first.detail,
          etherscanUrl: first.etherscanUrl,
          hashscanUrl: first.audit?.hashscanUrl,
        });
      }
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Withdraw Failed",
        detail: err instanceof Error ? err.message : "Failed to execute withdraw",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleBloxchainTest = async (mode: "ALLOWED" | "REJECTED") => {
    setBusyAction(`blox-${mode}`);
    try {
      const res = await fetch(`${AGENT_URL}/api/bloxchain/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGuardrailTrace({
          kind: "REJECTED",
          title: "GuardController Error",
          detail: data.error || "GuardController request failed",
          timestamp: new Date().toISOString(),
        });
        return;
      }
      setGuardrailTrace({
        kind: mode,
        title: data.title,
        detail: data.detail,
        etherscanUrl: data.etherscanUrl,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      setGuardrailTrace({
        kind: "REJECTED",
        title: "Agent Offline for Live MetaTx",
        detail:
          err instanceof Error
            ? `Connect local agent (${AGENT_URL}) with SEPOLIA_PRIVATE_KEY + BLOXCHAIN_GOVERNED_ACCOUNT.`
            : "Agent unreachable",
        timestamp: new Date().toISOString(),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleX402AutoPay = async () => {
    setBusyAction("x402");
    try {
      const res = await fetch(`${AGENT_URL}/api/x402/auto-pay`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "x402 Settlement Failed",
          detail: data.error || "Unable to settle x402 request",
        });
        return;
      }
      await fetchPnlLedger();
      await syncLivePools(false);
      setActionBanner({
        tone: "success",
        title: "x402 Hedera Micro-Payment Settled On-Chain",
        detail: `Settled 0.25 HBAR via ExactHederaScheme (${data.txId || data.settlementMode}).`,
        hashscanUrl: data.hashscanUrl,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "x402 Requires Agent Backend",
        detail: err instanceof Error ? err.message : "Agent unreachable",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveEns = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensInput.trim()) return;
    setEnsLoading(true);
    try {
      const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(ensInput.trim())}`);
      const data = (await res.json()) as EnsResolution;
      setEnsResult(data);
      if (data.records?.bloxchainAccount) setBloxchainAccount(data.records.bloxchainAccount);
      if (data.records?.hederaAccount) setHederaAccount(data.records.hederaAccount);
      if (!connectedWallet && data.resolvedAddress) {
        setSepoliaAccount(data.resolvedAddress);
        void syncLivePools(true, data.resolvedAddress);
      }
    } finally {
      setEnsLoading(false);
    }
  };

  const protocolsList = useMemo(
    () => ["ALL", ...Array.from(new Set(pools.map((p) => p.protocol)))],
    [pools]
  );

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#0F172A]">
      {/* Top Telemetry Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight">SentinelYield</h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <Radio className="h-3 w-3 animate-pulse" />
                  LIVE ON-CHAIN DISCOVERY
                </span>
                {agentOnline && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                    Monitor #{scanCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Real-Time Multi-Protocol Pool Discovery • Optimal Yield Selection • Active Stake Anomaly Defense
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            {hederaAccount && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1">
                <span className="text-slate-500">Hedera:</span>{" "}
                <span className="font-semibold text-slate-800">{hederaAccount}</span>
                {hederaBalance !== null && (
                  <span className="ml-1.5 text-emerald-700">{hederaBalance} HBAR</span>
                )}
              </div>
            )}
            <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1">
              <span className="text-slate-500">{connectedWallet ? "Caller:" : "Sepolia:"}</span>{" "}
              <span className="font-semibold text-slate-800">
                {sepoliaAccount
                  ? `${sepoliaAccount.slice(0, 6)}...${sepoliaAccount.slice(-4)}`
                  : "ENSv2 Resolving..."}
              </span>
              {sepoliaBalance !== null && (
                <span className="ml-1.5 text-emerald-700">{sepoliaBalance} ETH</span>
              )}
            </div>
            <button
              onClick={() => void connectBrowserWallet()}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-sans text-xs font-semibold ${
                connectedWallet
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              {connectedWallet
                ? `Wallet: ${connectedWallet.slice(0, 6)}...${connectedWallet.slice(-4)}`
                : "Connect Wallet"}
            </button>
            <button
              onClick={() => void syncLivePools(true)}
              disabled={loadingPools || busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-sans text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingPools ? "animate-spin" : ""}`} />
              Scan On-Chain Now
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {actionBanner && (
          <div
            className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 text-xs ${
              actionBanner.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : actionBanner.tone === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            <div>
              <p className="font-semibold">{actionBanner.title}</p>
              <p className="mt-0.5 opacity-90">{actionBanner.detail}</p>
            </div>
            <div className="flex items-center gap-3 font-mono">
              {actionBanner.etherscanUrl && (
                <a
                  href={actionBanner.etherscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  Etherscan <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
              {actionBanner.hashscanUrl && (
                <a
                  href={actionBanner.hashscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  HashScan HCS <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* Primary Action Grid: Best Pool Selection vs Live Staked Position Monitor */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Card 1: Dynamic Optimal Pool Selection & Real Staking */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Autonomous Optimal Pool Selector
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Evaluates {pools.length} live reserves discovered from on-chain registries (zero fixed .env pools) and blocks high-APY pools showing utilization or TVL anomalies.
                </p>
              </div>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                {criticalPools.length} CRITICAL Filtered
              </span>
            </div>

            {bestStakeablePool ? (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      #1 Risk-Adjusted Healthy Target
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">
                      {bestStakeablePool.poolName}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        ({bestStakeablePool.protocol} • {bestStakeablePool.chain})
                      </span>
                    </h3>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-xl font-bold tabular-nums text-emerald-700">
                      {(bestStakeablePool.apyBps / 100).toFixed(2)}% APY
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      Util {(bestStakeablePool.utilizationBps / 100).toFixed(1)}% • Score{" "}
                      {bestStakeablePool.riskAdjustedScore.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-emerald-200/70 pt-3 text-xs font-mono">
                  <div>
                    <div className="text-slate-500 font-sans">Available Cash</div>
                    <div className="font-semibold tabular-nums">
                      {formatCompact(bestStakeablePool.availableLiquidity)} {bestStakeablePool.symbol}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">My On-Chain Stake</div>
                    <div className="font-semibold tabular-nums text-emerald-700">
                      {bestStakeablePool.userStaked.toFixed(4)} {bestStakeablePool.symbol}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Pool Contract</div>
                    <div className="truncate font-semibold">
                      {bestStakeablePool.address.slice(0, 6)}...{bestStakeablePool.address.slice(-4)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={stakeAmount}
                      onChange={(e) => setStakeAmount(e.target.value)}
                      className="w-20 font-mono font-semibold text-slate-900 focus:outline-none"
                      aria-label="Stake amount"
                    />
                    <span className="ml-1 font-mono text-slate-500">{bestStakeablePool.symbol}</span>
                  </div>
                  <button
                    onClick={() => void handleStakePool()}
                    disabled={busyAction !== null}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    {busyAction === "stake-auto"
                      ? "Staking On-Chain..."
                      : connectedWallet
                        ? `Stake (${bestStakeablePool.symbol}) via Connected Wallet`
                        : `Stake Optimal Pool (${bestStakeablePool.symbol}) On-Chain`}
                  </button>
                </div>
                {connectedWallet && (
                  <label className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableAutoExitGuard}
                      onChange={(e) => setEnableAutoExitGuard(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>
                      Grant 1-click aToken auto-exit allowance so monitor can emergency-withdraw back to my wallet if anomaly triggers
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                {loadingPools
                  ? "Querying live protocol registries on Sepolia & Hedera Testnet..."
                  : "No healthy stakeable pools currently pass all anomaly guardrails."}
              </div>
            )}

            {criticalPools.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  <strong>Anomalies Avoided Automatically:</strong> Agent rejected{" "}
                  {criticalPools.slice(0, 3).map((p) => `${p.poolName} (${(p.apyBps / 100).toFixed(1)}% APY, ${(p.utilizationBps / 100).toFixed(1)}% util)`).join(", ")}
                  {criticalPools.length > 3 ? ` + ${criticalPools.length - 3} more` : ""}.
                </span>
              </div>
            )}
          </div>

          {/* Card 2: Real-Time Active Staked Position Monitor */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Active Staked Pool Anomaly Monitor
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  5-Tier Real-Time Defense: Tier 1 (≥15%/2m partial), Tier 2 (≥30%/10m + blacklist), Tier 3 (≥50%/10m + HCS), Guard 4 (&gt;92% util / &gt;35% cash 5m), Guard 5 (&gt;5% oracle deviation).
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  stakedPools.some((p) => p.severity === "CRITICAL")
                    ? "bg-rose-100 text-rose-700"
                    : stakedPools.length > 0
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {stakedPools.length} Staked {stakedPools.length === 1 ? "Pool" : "Pools"}
              </span>
            </div>

            {stakedPools.length > 0 ? (
              <div className="mt-4 space-y-3">
                {stakedPools.map((sp) => (
                  <div
                    key={sp.poolId}
                    className={`rounded-lg border p-3.5 ${
                      sp.severity === "CRITICAL"
                        ? "border-rose-300 bg-rose-50"
                        : "border-slate-200 bg-slate-50/70"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{sp.poolName}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              sp.severity === "CRITICAL"
                                ? "bg-rose-200 text-rose-800"
                                : sp.severity === "WARNING"
                                  ? "bg-amber-200 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {sp.severity === "SAFE" ? "MONITORING • SAFE" : sp.severity}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">{sp.reason}</p>
                      </div>
                      <button
                        onClick={() => void handleWithdrawPool(sp.poolId)}
                        disabled={busyAction !== null}
                        className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        {busyAction === `withdraw-${sp.poolId}`
                          ? "Withdrawing..."
                          : "Emergency Withdraw On-Chain"}
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-200 pt-2.5 text-xs font-mono">
                      <div>
                        <div className="font-sans text-slate-500">Live Stake</div>
                        <div className="font-semibold tabular-nums text-emerald-700">
                          {sp.userStaked.toFixed(4)} {sp.symbol}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Live APY</div>
                        <div className="font-semibold tabular-nums">
                          {(sp.apyBps / 100).toFixed(2)}%
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Utilization</div>
                        <div className="font-semibold tabular-nums">
                          {(sp.utilizationBps / 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">10m TVL Drop</div>
                        <div className="font-semibold tabular-nums">
                          {(sp.tvlDropPct ?? 0).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/50 px-4 py-8 text-center">
                <ShieldCheck className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-700">
                  No Active On-Chain Stake Monitored Yet
                </p>
                <p className="mt-1 max-w-sm text-[11px] text-slate-500">
                  Click &quot;Stake Optimal Pool On-Chain&quot; on the left to supply testnet assets into the #1 discovered pool; the real-time monitor will immediately begin guarding your live aToken position.
                </p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
              <span>5-Tier Guards: 15%/2m | 30%/10m+BL | 50%/10m+HCS | &gt;92% Util / &gt;35% Cash 5m | &gt;5% Oracle</span>
              <span>
                Last RPC sync:{" "}
                {lastUpdatedMs ? new Date(lastUpdatedMs).toLocaleTimeString() : "pending..."}
              </span>
            </div>
          </div>
        </section>

        {/* Discovered On-Chain Pools Table */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Live On-Chain Discovered Yield Pools ({filteredPools.length} of {pools.length})
              </h2>
              <p className="text-xs text-slate-500">
                Queried dynamically from Aave V3 PoolAddressesProvider, Compound V3 Comet, and Bonzo Finance ProtocolDataProvider.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {protocolsList.map((proto) => (
                  <button
                    key={proto}
                    onClick={() => setProtocolFilter(proto)}
                    className={`rounded px-2.5 py-1 font-medium transition ${
                      protocolFilter === proto
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {proto}
                  </button>
                ))}
              </div>
              <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {(["ALL", "SAFE", "CRITICAL"] as const).map((hf) => (
                  <button
                    key={hf}
                    onClick={() => setHealthFilter(hf)}
                    className={`rounded px-2 py-1 font-medium ${
                      healthFilter === hf
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    {hf}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter symbol..."
                  className="w-36 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Pool / Protocol</th>
                  <th className="px-4 py-2.5">Chain</th>
                  <th className="px-4 py-2.5 text-right">Available Cash</th>
                  <th className="px-4 py-2.5 text-right">Utilization</th>
                  <th className="px-4 py-2.5 text-right">Supply APY</th>
                  <th className="px-4 py-2.5 text-right">My Stake</th>
                  <th className="px-4 py-2.5">Anomaly Guard</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPools.map((pool) => {
                  const isBest = bestStakeablePool?.poolId === pool.poolId;
                  return (
                    <tr
                      key={pool.poolId}
                      className={`hover:bg-slate-50/70 ${
                        pool.userStaked > 0
                          ? "bg-emerald-50/30"
                          : isBest
                            ? "bg-emerald-50/20"
                            : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{pool.poolName}</span>
                          {isBest && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              #1 OPTIMAL
                            </span>
                          )}
                          {pool.userStaked > 0 && (
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              STAKED
                            </span>
                          )}
                          {pool.blacklisted && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              BLACKLISTED
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {pool.protocol} • {pool.tokenAddress.slice(0, 6)}...
                          {pool.tokenAddress.slice(-4)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{pool.chain}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCompact(pool.availableLiquidity)} {pool.symbol}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            pool.utilizationBps > 9200
                              ? "font-semibold text-rose-600"
                              : pool.utilizationBps >= 8000
                                ? "text-amber-600"
                                : "text-slate-700"
                          }
                        >
                          {(pool.utilizationBps / 100).toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {(pool.apyBps / 100).toFixed(2)}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {pool.userStaked > 0 ? (
                          <span className="font-semibold text-emerald-700">
                            {pool.userStaked.toFixed(4)} {pool.symbol}
                          </span>
                        ) : (
                          <span className="text-slate-400">0.00</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          {pool.severity === "SAFE" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : pool.severity === "WARNING" ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                          )}
                          <span className="max-w-[210px] truncate text-[11px] text-slate-600" title={pool.reason}>
                            {pool.reason}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {pool.userStaked > 0 ? (
                          <button
                            onClick={() => void handleWithdrawPool(pool.poolId)}
                            disabled={busyAction !== null}
                            className="rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Withdraw
                          </button>
                        ) : pool.stakeSupported && pool.severity !== "CRITICAL" ? (
                          <button
                            onClick={() => void handleStakePool(pool.poolId)}
                            disabled={busyAction !== null}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Stake
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {pool.severity === "CRITICAL" ? "Blocked" : "Read-Only"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Governance, Real-Time Monitor Log, and x402 / ENSv2 Panel */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Monitor Feed */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Radio className="h-4 w-4 text-emerald-600" />
                Live Pool Monitor Heartbeat
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                Scans: {scanCount}
              </span>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
              {monitorEvents.length === 0 ? (
                <p className="text-slate-500">
                  {agentOnline
                    ? "Waiting for next monitor event..."
                    : "Start agent server to view real-time background monitor ticks and auto-exit events."}
                </p>
              ) : (
                monitorEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-md border p-2.5 ${
                      ev.type === "AUTO_EMERGENCY_EXIT" || ev.type === "ANOMALY_ALERT"
                        ? "border-rose-200 bg-rose-50"
                        : ev.type === "STAKE" || ev.type === "WITHDRAW"
                          ? "border-emerald-200 bg-emerald-50/50"
                          : "border-slate-100 bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                      <span className="font-semibold text-slate-700">{ev.type}</span>
                      <span>{new Date(ev.timestampMs).toLocaleTimeString()}</span>
                    </div>
                    <p className="mt-1 text-slate-700">{ev.message}</p>
                    {(ev.etherscanUrl || ev.hcsHashscanUrl) && (
                      <div className="mt-1 flex gap-3 font-mono text-[11px]">
                        {ev.etherscanUrl && (
                          <a
                            href={ev.etherscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 underline"
                          >
                            Sepolia Tx
                          </a>
                        )}
                        {ev.hcsHashscanUrl && (
                          <a
                            href={ev.hcsHashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-700 underline"
                          >
                            HCS #{ev.hcsSequenceNumber}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* ParticleCS Bloxchain GuardController */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Lock className="h-4 w-4 text-slate-700" />
                Bloxchain GuardController (Sepolia)
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                {bloxchainAccount
                  ? `${bloxchainAccount.slice(0, 6)}...${bloxchainAccount.slice(-4)}`
                  : "ENSv2 Resolving..."}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              On-chain RBAC & selector allowlist enforced via ParticleCS BasicAccount before every guarded meta-transaction.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void handleBloxchainTest("ALLOWED")}
                disabled={busyAction !== null}
                className="flex-1 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
              >
                {busyAction === "blox-ALLOWED" ? "Executing..." : "Run ALLOWED Tx"}
              </button>
              <button
                onClick={() => void handleBloxchainTest("REJECTED")}
                disabled={busyAction !== null}
                className="flex-1 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {busyAction === "blox-REJECTED" ? "Probing..." : "Run REJECTED Tx"}
              </button>
            </div>
            {guardrailTrace && (
              <div
                className={`mt-3 rounded-lg border p-3 text-xs ${
                  guardrailTrace.kind === "ALLOWED"
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-rose-200 bg-rose-50/50"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {guardrailTrace.kind === "ALLOWED" ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                  )}
                  <span>{guardrailTrace.title}</span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-600 break-all">
                  {guardrailTrace.detail}
                </p>
                {guardrailTrace.etherscanUrl && (
                  <a
                    href={guardrailTrace.etherscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 underline"
                  >
                    View on Sepolia Etherscan <ArrowUpRight className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* ENSv2 Identity & Hedera x402 P&L */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                ENSv2 Identity & Hedera x402 P&amp;L
              </h3>
              <form onSubmit={handleResolveEns} className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={ensInput}
                  onChange={(e) => setEnsInput(e.target.value)}
                  placeholder="sentinelyield.eth"
                  className="flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={ensLoading}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {ensLoading ? "..." : "Resolve"}
                </button>
              </form>
              {ensResult && (
                <div className="mt-2 rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px]">
                  <div>
                    <span className="text-slate-500">{ensResult.ensName}:</span>{" "}
                    {ensResult.resolvedAddress || "Not yet claimed on Sepolia"}
                  </div>
                  {ensResult.records?.maxTvlDropPct && (
                    <div className="text-emerald-700">
                      Policy: drop ≤{ensResult.records.maxTvlDropPct}% / {ensResult.records.windowSec}s
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Hedera x402 Settlement (Real Testnet)
                </span>
                {pnlSummary && (
                  <span
                    className={`font-mono text-xs font-bold ${
                      pnlSummary.isProfitable ? "text-emerald-700" : "text-rose-600"
                    }`}
                  >
                    Net {pnlSummary.netProfitHbar >= 0 ? "+" : ""}
                    {pnlSummary.netProfitHbar.toFixed(4)} HBAR
                  </span>
                )}
              </div>
              <button
                onClick={() => void handleX402AutoPay()}
                disabled={busyAction !== null}
                className="mt-2 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                {busyAction === "x402"
                  ? "Settling HTTP 402 via ExactHederaScheme..."
                  : "Settle Paid x402 Protection Call (0.25 HBAR)"}
              </button>
              {ledger.length > 0 && (
                <div className="mt-2 max-h-28 space-y-1 overflow-y-auto font-mono text-[10px]">
                  {ledger.slice(0, 4).map((row) => (
                    <div key={row.id} className="flex items-center justify-between text-slate-600">
                      <span className="truncate pr-2">{row.description}</span>
                      <span
                        className={
                          row.amountHbar >= 0 ? "text-emerald-700 shrink-0" : "text-rose-600 shrink-0"
                        }
                      >
                        {row.amountHbar >= 0 ? `+${row.amountHbar}` : row.amountHbar} HBAR
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

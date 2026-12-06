"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { AppleNav } from "@/components/AppleNav";
import { DemoLabPanel } from "@/components/DemoLabPanel";
import { EnsGuardrailPanel } from "@/components/EnsGuardrailPanel";
import { HederaLedgerPanel } from "@/components/HederaLedgerPanel";
import { TvlVelocityChart } from "@/components/TvlVelocityChart";
import {
  GUARD_LABELS,
  type AgentCapabilities,
  type BlacklistedPoolEntry,
  type EnsResolution,
  type GuardrailTrace,
  type LedgerRow,
  type LivePool,
  type MonitorEvent,
  type PnlSummary,
  type RiskPolicy,
  type TriggeredGuardId,
  type WorkspaceTab,
} from "@/types/sentinel";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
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
        throw new Error(`Transaction failed on-chain: ${txHash}`);
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Timed out waiting for confirmation of ${txHash}`);
}

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";

function formatSafetyLabel(pool: LivePool): string {
  if (pool.blacklisted) return "Paused (Cooldown)";
  const guardKey = pool.triggeredGuards?.[0] as TriggeredGuardId | undefined;
  const guardText = guardKey ? GUARD_LABELS[guardKey] : null;
  if (pool.severity === "CRITICAL") return guardText ?? "Too Full / Unsafe";
  if (pool.severity === "WARNING") {
    return guardText ?? "Watch Closely";
  }
  return "Healthy";
}

function formatCash(num: number): string {
  if (!Number.isFinite(num)) return "0";
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  if (num >= 1) return num.toFixed(2);
  if (num > 0) return num.toFixed(4);
  return "0";
}

function formatWalletBal(num: number | undefined): string {
  if (num == null || !Number.isFinite(num) || num <= 0) return "0";
  if (num >= 1_000) return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (num >= 1) return num.toFixed(2);
  return num.toFixed(4);
}

export default function SentinelYieldConsole() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [pools, setPools] = useState<LivePool[]>([]);

  useEffect(() => {
    const activeTheme =
      document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    setTheme(activeTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("sentinelyield-theme", next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [loadingPools, setLoadingPools] = useState<boolean>(true);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [agentOnline, setAgentOnline] = useState<boolean>(false);

  const [hederaAccount, setHederaAccount] = useState<string>(
    process.env.NEXT_PUBLIC_HEDERA_ACCOUNT_ID || ""
  );
  const [hederaBalance, setHederaBalance] = useState<string | null>(null);
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);
  const [sepoliaAccount, setSepoliaAccount] = useState<string>("");
  const [agentSepoliaAccount, setAgentSepoliaAccount] = useState<string>("");
  const [treasuryAddress, setTreasuryAddress] = useState<string>("");
  const [sepoliaBalance, setSepoliaBalance] = useState<string | null>(null);
  const [bloxchainAccount, setBloxchainAccount] = useState<string>(
    process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT || ""
  );
  const [autopilotVaultAddress, setAutopilotVaultAddress] = useState<string | null>(
    process.env.NEXT_PUBLIC_AUTOPILOT_VAULT_ADDRESS || null
  );
  const [enableAutoExitGuard, setEnableAutoExitGuard] = useState<boolean>(true);

  const [protocolFilter, setProtocolFilter] = useState<string>("ALL");
  const [healthFilter, setHealthFilter] = useState<"ALL" | "SAFE" | "CRITICAL">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [stakeAmount, setStakeAmount] = useState<string>("");
  const [selectedTokenSymbol, setSelectedTokenSymbol] = useState<string | null>(null);
  const [splitPreview, setSplitPreview] = useState<{
    symbol: string;
    totalAmount: number;
    strategy: "MULTI_POOL_SPLIT" | "SINGLE_POOL_OPTIMAL" | "HOLD_IN_SAFE_STANDBY";
    allocations: Array<{
      poolId: string;
      poolName: string;
      protocol: string;
      amount: number;
      sharePct: number;
      preDepositApyBps: number;
      projectedPostDepositApyBps: number;
      estimatedAnnualYield: number;
    }>;
    blendedApyBps: number;
    totalEstimatedAnnualYield: number;
    optimizationGainYield: number;
    summary: string;
  } | null>(null);
  const [withdrawAmounts, setWithdrawAmounts] = useState<Record<string, string>>({});
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const prevInvestSymbolRef = useRef<string | null>(null);
  const connectedWalletRef = useRef<string | null>(null);
  const syncSeqRef = useRef<number>(0);
  const [monitorEvents, setMonitorEvents] = useState<MonitorEvent[]>([]);
  const [dismissedRescueIds, setDismissedRescueIds] = useState<string[]>([]);
  const [rescueNowMs, setRescueNowMs] = useState<number>(() => Date.now());
  const [blacklistedPools, setBlacklistedPools] = useState<BlacklistedPoolEntry[]>([]);
  const [scanCount, setScanCount] = useState<number>(0);
  const [capabilities, setCapabilities] = useState<AgentCapabilities | null>(null);
  const [policy, setPolicy] = useState<RiskPolicy | null>(null);

  const [actionBanner, setActionBanner] = useState<{
    tone: "success" | "error" | "info";
    title: string;
    detail: string;
    etherscanUrl?: string;
    hashscanUrl?: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [guardrailTrace, setGuardrailTrace] = useState<GuardrailTrace | null>(null);

  const [ensInput, setEnsInput] = useState<string>(
    process.env.NEXT_PUBLIC_AGENT_ENS_NAME || ""
  );
  const [ensResult, setEnsResult] = useState<EnsResolution | null>(null);
  const [ensLoading, setEnsLoading] = useState<boolean>(false);

  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [pnlSummary, setPnlSummary] = useState<PnlSummary | null>(null);

  const applyAgentState = useCallback((agentData: Record<string, unknown>) => {
    if (agentData.policy && typeof agentData.policy === "object") {
      setPolicy(agentData.policy as RiskPolicy);
    }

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
          tvlDropPct2m?: number;
          cashDropPct5m?: number;
          oracleDeviationPct?: number;
          riskAdjustedScore: number;
        }>)
      : [];
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));

    if (discovery?.agentHederaAccountId) setHederaAccount(discovery.agentHederaAccountId);
    if (discovery?.agentHederaHbarBalance !== undefined) {
      setHederaBalance(discovery.agentHederaHbarBalance);
    }
    if (discovery?.agentSepoliaAddress) {
      setAgentSepoliaAccount(discovery.agentSepoliaAddress);
    }
    if (connectedWalletRef.current) {
      setSepoliaAccount(connectedWalletRef.current);
    }
    if (discovery?.discoveredAtMs) setLastUpdatedMs(discovery.discoveredAtMs);

    const expectedWallet = connectedWalletRef.current?.toLowerCase() ?? null;
    const payloadCaller = discovery?.callerAddress ? discovery.callerAddress.toLowerCase() : null;
    const callerMatches = expectedWallet ? payloadCaller === expectedWallet : payloadCaller === null;

    if (Array.isArray(discovery?.pools) && callerMatches) {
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
          directStaked: Number(raw.directStaked ?? 0),
          autopilotDeployed: Number(raw.autopilotDeployed ?? 0),
          autopilotStandby: Number(raw.autopilotStandby ?? 0),
          walletBalance: Number(raw.walletBalance ?? 0),
          availableLiquidity: Number(raw.availableLiquidity ?? 0),
          totalAssets: Number(raw.totalAssets ?? 0),
          utilizationBps: Number(raw.utilizationBps ?? 0),
          apyBps: Number(raw.apyBps ?? 0),
          severity: ev?.severity ?? "SAFE",
          withdrawPct: ev?.withdrawPct ?? 0,
          blacklisted: Boolean(ev?.blacklisted),
          triggeredGuards: (ev?.triggeredGuards ?? []) as TriggeredGuardId[],
          riskAdjustedScore: ev?.riskAdjustedScore ?? 0,
          reason: ev?.reason ?? "Healthy liquidity & utilization",
          peakTvlInWindow: ev?.peakTvlInWindow,
          tvlDropPct: ev?.tvlDropPct ?? 0,
          tvlDropPct2m: ev?.tvlDropPct2m ?? 0,
          cashDropPct5m: ev?.cashDropPct5m ?? 0,
          oracleDeviationPct: ev?.oracleDeviationPct ?? 0,
        };
      });
      setPools(merged);
    }

    const mon = agentData.monitor as {
      scanCount?: number;
      blacklistedPools?: BlacklistedPoolEntry[];
      events?: MonitorEvent[];
    };
    if (typeof mon?.scanCount === "number") setScanCount(mon.scanCount);
    if (Array.isArray(mon?.blacklistedPools)) setBlacklistedPools(mon.blacklistedPools);
    if (Array.isArray(mon?.events)) {
      setMonitorEvents(mon.events);
      setRescueNowMs(Date.now());
    }

    if (Array.isArray(agentData.autoExits)) {
      const exits = agentData.autoExits as Array<{
        poolName?: string;
        symbol?: string;
        withdrew?: boolean;
        amountWithdrawn?: number;
        etherscanUrl?: string;
        detail?: string;
      }>;
      const executed = exits.find((x) => x.withdrew);
      if (executed) {
        setActionBanner({
          tone: "info",
          title: `Auto-Rescue Triggered: Saved ${Number(executed.amountWithdrawn ?? 0).toFixed(4)} ${executed.symbol ?? ""}`,
          detail:
            executed.detail ||
            `Automatically exited ${executed.poolName || "a risky vault"} to protect your deposit.`,
          etherscanUrl: executed.etherscanUrl,
        });
      }
    }
  }, []);

  const activeCaller = connectedWallet || "";

  const syncLivePools = useCallback(
    async (forceAgentScan = false, callerOverride?: string) => {
      const seq = ++syncSeqRef.current;
      const targetCaller =
        callerOverride !== undefined ? callerOverride : connectedWalletRef.current || "";
      const liveQuery = targetCaller ? `?caller=${encodeURIComponent(targetCaller)}` : "";

      try {
        const agentEndpoint = forceAgentScan
          ? `${AGENT_URL}/api/monitor/scan`
          : `${AGENT_URL}/api/pools/discover${liveQuery}`;
        const agentRes = await fetch(agentEndpoint, {
          method: forceAgentScan ? "POST" : "GET",
          cache: "no-store",
          headers: forceAgentScan ? { "Content-Type": "application/json" } : undefined,
          body: forceAgentScan
            ? JSON.stringify({
                reason: "User triggered live scan",
                callerAddress: targetCaller || undefined,
              })
            : undefined,
        });
        if (seq !== syncSeqRef.current) return;
        if (agentRes.ok) {
          const agentJson = (await agentRes.json()) as Record<string, unknown>;
          if (seq !== syncSeqRef.current) return;
          setAgentOnline(true);
          applyAgentState(agentJson);
          setLoadingPools(false);
          return;
        }
      } catch {
        if (seq !== syncSeqRef.current) return;
        setAgentOnline(false);
      }

      try {
        const res = await fetch(`/api/network/live${liveQuery}`, { cache: "no-store" });
        if (!res.ok || seq !== syncSeqRef.current) return;
        const data = await res.json();
        if (seq !== syncSeqRef.current) return;
        if (data.hederaAccount) setHederaAccount(data.hederaAccount);
        setHederaBalance(data.hederaHbarBalance ?? null);
        if (data.agentSepoliaAccount) setAgentSepoliaAccount(data.agentSepoliaAccount);
        if (connectedWalletRef.current) {
          setSepoliaAccount(connectedWalletRef.current);
          if (data.sepoliaEthBalance !== undefined && data.sepoliaEthBalance !== null) {
            setSepoliaBalance(data.sepoliaEthBalance);
          }
        }
        if (data.bloxchainAccount) setBloxchainAccount(data.bloxchainAccount);
        if (data.discoveredAtMs) setLastUpdatedMs(data.discoveredAtMs);
        if (Array.isArray(data.pools)) {
          const expected = connectedWalletRef.current?.toLowerCase() ?? null;
          const fallbackCaller = data.sepoliaAccount
            ? String(data.sepoliaAccount).toLowerCase()
            : null;
          if (expected ? fallbackCaller === expected : fallbackCaller === null) {
            setPools(data.pools);
          }
        }
      } finally {
        setLoadingPools(false);
      }
    },
    [applyAgentState, activeCaller]
  );

  const fetchConnectedEthBalance = useCallback(async (account: string) => {
    const eth = getEthereumProvider();
    if (!eth) return;
    try {
      const hexBal = (await eth.request({
        method: "eth_getBalance",
        params: [account, "latest"],
      })) as string;
      if (typeof hexBal === "string" && hexBal.startsWith("0x")) {
        const wei = BigInt(hexBal);
        const ethNum = Number(wei) / 1e18;
        setSepoliaBalance(ethNum.toFixed(4));
      }
    } catch {
      // Ignore transient RPC read error from browser provider
    }
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch(`${AGENT_URL}/api/health`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setAgentOnline(Boolean(data.ok));
      if (data.capabilities) setCapabilities(data.capabilities as AgentCapabilities);
      if (data.policy) setPolicy(data.policy as RiskPolicy);
      if (data.governedAccount) setBloxchainAccount(String(data.governedAccount));
      if (data.autopilotVaultAddress) setAutopilotVaultAddress(String(data.autopilotVaultAddress));
      if (data.hederaAccountId) setHederaAccount(String(data.hederaAccountId));
      if (data.sepoliaAddress) setAgentSepoliaAccount(String(data.sepoliaAddress));
      if (data.treasuryAddress) setTreasuryAddress(String(data.treasuryAddress));
    } catch {
      // Agent offline on hosted demo
    }
  }, []);

  const applyConnectedAccount = useCallback(
    async (account: string | null, announce = false) => {
      connectedWalletRef.current = account;
      setConnectedWallet(account);
      if (!account) {
        setSepoliaAccount("");
        setSepoliaBalance(null);
        setStakeAmount("");
        setSplitPreview(null);
        await fetchHealth();
        await syncLivePools(false, "");
        return;
      }
      setSepoliaAccount(account);
      void fetchConnectedEthBalance(account);
      try {
        await fetch(`${AGENT_URL}/api/monitor/watch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callerAddress: account }),
        });
      } catch {
        // Offline demo mode continues without crashing
      }
      if (announce) {
        setActionBanner({
          tone: "success",
          title: `Wallet Connected (${account.slice(0, 6)}...${account.slice(-4)})`,
          detail: "Live wallet balances loaded. Deposits and withdrawals will sign from your MetaMask.",
        });
      }
      await syncLivePools(false, account);
    },
    [fetchConnectedEthBalance, fetchHealth, syncLivePools]
  );

  const connectBrowserWallet = async () => {
    const eth = getEthereumProvider();
    if (!eth) {
      setActionBanner({
        tone: "info",
        title: "No Browser Wallet Found",
        detail:
          "Install MetaMask (or another browser wallet) to invest directly from your own address. You can still browse all live rates right now.",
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
        // user kept current chain
      }
      try {
        localStorage.removeItem("sentinelyield-wallet-disconnected");
      } catch {
        // Ignore storage errors
      }
      await applyConnectedAccount(accounts[0], true);
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Wallet Connection Cancelled",
        detail: err instanceof Error ? err.message : "Could not connect wallet.",
      });
    }
  };

  const disconnectBrowserWallet = async () => {
    try {
      localStorage.setItem("sentinelyield-wallet-disconnected", "1");
    } catch {
      // Ignore storage errors
    }
    const eth = getEthereumProvider();
    if (eth) {
      try {
        await eth.request({
          method: "wallet_revokePermissions",
          params: [{ eth_accounts: {} }],
        });
      } catch {
        // Older EIP-1193 wallets may not support wallet_revokePermissions
      }
    }
    setSelectedTokenSymbol(null);
    setSelectedPoolId(null);
    setWithdrawAmounts({});
    setSepoliaBalance(null);
    setActionBanner({
      tone: "info",
      title: "Wallet Disconnected",
      detail: "Your MetaMask session has been disconnected. Connect again anytime to manage deposits.",
    });
    await applyConnectedAccount(null, false);
  };

  const fetchPnlLedger = useCallback(async () => {
    try {
      const res = await fetch(`${AGENT_URL}/api/hedera/pnl`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.hederaAccountId) setHederaAccount(String(data.hederaAccountId));
      if (data.liveHbarBalance !== undefined && data.liveHbarBalance !== null) {
        setHederaBalance(String(data.liveHbarBalance));
      }
      setPnlSummary({
        hederaAccountId: data.hederaAccountId ? String(data.hederaAccountId) : "",
        hcsTopicId: data.hcsTopicId ? String(data.hcsTopicId) : null,
        liveHbarBalance:
          data.liveHbarBalance !== undefined && data.liveHbarBalance !== null
            ? String(data.liveHbarBalance)
            : null,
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
    const eth = getEthereumProvider();
    let mounted = true;
    if (eth) {
      void (async () => {
        try {
          const manuallyDisconnected =
            typeof window !== "undefined" &&
            localStorage.getItem("sentinelyield-wallet-disconnected") === "1";
          if (manuallyDisconnected) return;
          const existing = (await eth.request({ method: "eth_accounts" })) as string[];
          if (mounted && Array.isArray(existing) && existing.length > 0 && existing[0]) {
            await applyConnectedAccount(existing[0], false);
          }
        } catch {
          // ignore
        }
      })();
      const onAccountsChanged = (accountsArg: unknown) => {
        const arr = Array.isArray(accountsArg) ? (accountsArg as string[]) : [];
        if (arr[0]) {
          try {
            localStorage.removeItem("sentinelyield-wallet-disconnected");
          } catch {
            // ignore
          }
        }
        void applyConnectedAccount(arr[0] ?? null, Boolean(arr[0]));
      };
      const onChainChanged = () => {
        if (connectedWalletRef.current) {
          void fetchConnectedEthBalance(connectedWalletRef.current);
          void syncLivePools(true, connectedWalletRef.current);
        }
      };
      eth.on?.("accountsChanged", onAccountsChanged);
      eth.on?.("chainChanged", onChainChanged);
      return () => {
        mounted = false;
        eth.removeListener?.("accountsChanged", onAccountsChanged);
        eth.removeListener?.("chainChanged", onChainChanged);
      };
    }
    return () => {
      mounted = false;
    };
  }, [applyConnectedAccount, fetchConnectedEthBalance, syncLivePools]);

  useEffect(() => {
    void fetchHealth();
    void syncLivePools(false);
    void fetchPnlLedger();
    if (connectedWalletRef.current) {
      void fetchConnectedEthBalance(connectedWalletRef.current);
    }
    const refreshAll = () => {
      void fetchHealth();
      void syncLivePools(false);
      void fetchPnlLedger();
      if (connectedWalletRef.current) {
        void fetchConnectedEthBalance(connectedWalletRef.current);
      }
    };
    const interval = setInterval(refreshAll, 20_000);
    const onVis = () => {
      if (document.visibilityState === "visible") refreshAll();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchHealth, syncLivePools, fetchPnlLedger, fetchConnectedEthBalance]);

  // Auto-expire temporary AI auto-rescue alert banners after 90 seconds
  useEffect(() => {
    const hasActiveRescue = monitorEvents.some(
      (ev) =>
        ev.type === "AUTO_EMERGENCY_EXIT" &&
        !dismissedRescueIds.includes(ev.id) &&
        Date.now() - ev.timestampMs <= 90_000
    );
    if (!hasActiveRescue) return;
    const t = setInterval(() => {
      setRescueNowMs(Date.now());
    }, 5_000);
    return () => clearInterval(t);
  }, [monitorEvents, dismissedRescueIds]);

  const stakeablePools = useMemo(() => {
    return pools
      .filter(
        (p) =>
          p.severity !== "CRITICAL" &&
          !p.blacklisted &&
          p.stakeSupported &&
          p.availableLiquidity > 0
      )
      .sort((a, b) => {
        if (b.riskAdjustedScore !== a.riskAdjustedScore) {
          return b.riskAdjustedScore - a.riskAdjustedScore;
        }
        return b.apyBps - a.apyBps;
      });
  }, [pools]);

  const bestStakeablePool = stakeablePools[0] ?? null;

  const activeInvestPool = useMemo(() => {
    if (selectedPoolId) {
      const chosen = stakeablePools.find((p) => p.poolId === selectedPoolId);
      if (chosen) return chosen;
    }
    return bestStakeablePool;
  }, [selectedPoolId, stakeablePools, bestStakeablePool]);

  const autopilotTokens = useMemo(() => {
    const sepoliaPools = pools.filter(
      (p) =>
        p.chain === "sepolia" &&
        (p.protocol === "Aave V3" || p.protocol === "GuardedYieldPool") &&
        Boolean(p.tokenAddress)
    );
    const bySym = new Map<string, LivePool[]>();
    for (const p of sepoliaPools) {
      const sym = p.symbol.toUpperCase();
      if (!sym) continue;
      const arr = bySym.get(sym) ?? [];
      arr.push(p);
      bySym.set(sym, arr);
    }

    const pickBestSafe = (list: LivePool[]): LivePool | null => {
      const safe = list
        .filter(
          (p) =>
            p.severity !== "CRITICAL" &&
            !p.blacklisted &&
            p.stakeSupported &&
            p.availableLiquidity > 0
        )
        .sort((a, b) => b.riskAdjustedScore - a.riskAdjustedScore || b.apyBps - a.apyBps);
      return safe[0] ?? null;
    };

    const items: Array<{
      symbol: string;
      canonicalSymbol: string;
      walletBalance: number;
      bestSafePool: LivePool | null;
      fallbackPool: LivePool;
      apyBps: number;
      isBlocked: boolean;
    }> = [];

    const ethBalNum = Number(sepoliaBalance ?? 0);
    const wethPools = bySym.get("WETH");
    if (wethPools && wethPools.length > 0) {
      const bestSafeWeth = pickBestSafe(wethPools);
      items.push({
        symbol: "ETH",
        canonicalSymbol: "WETH",
        walletBalance: Number.isFinite(ethBalNum) ? ethBalNum : 0,
        bestSafePool: bestSafeWeth,
        fallbackPool: bestSafeWeth ?? wethPools[0],
        apyBps: (bestSafeWeth ?? wethPools[0]).apyBps,
        isBlocked: !bestSafeWeth,
      });
    }

    for (const [sym, list] of bySym.entries()) {
      const bestSafe = pickBestSafe(list);
      const fallbackPool = bestSafe ?? list[0];
      items.push({
        symbol: sym,
        canonicalSymbol: sym,
        walletBalance: fallbackPool.walletBalance ?? 0,
        bestSafePool: bestSafe,
        fallbackPool,
        apyBps: fallbackPool.apyBps,
        isBlocked: !bestSafe,
      });
    }

    return items.sort((a, b) => {
      const aHas = a.walletBalance > 0.0001 ? 1 : 0;
      const bHas = b.walletBalance > 0.0001 ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;
      const aGuarded = a.fallbackPool.protocol === "GuardedYieldPool" ? 1 : 0;
      const bGuarded = b.fallbackPool.protocol === "GuardedYieldPool" ? 1 : 0;
      if (bGuarded !== aGuarded) return bGuarded - aGuarded;
      if (a.isBlocked !== b.isBlocked) return a.isBlocked ? 1 : -1;
      if (b.apyBps !== a.apyBps) return b.apyBps - a.apyBps;
      return b.walletBalance - a.walletBalance;
    });
  }, [pools, sepoliaBalance]);

  const activeAutopilotToken = useMemo(() => {
    if (selectedTokenSymbol) {
      const found = autopilotTokens.find((t) => t.symbol === selectedTokenSymbol);
      if (found) return found;
    }
    return autopilotTokens[0] ?? null;
  }, [selectedTokenSymbol, autopilotTokens]);

  useEffect(() => {
    const sym = activeAutopilotToken?.symbol;
    const amt = Number(stakeAmount);
    if (!sym || !Number.isFinite(amt) || amt <= 0) {
      setSplitPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`${AGENT_URL}/api/autopilot/preview`, {
            method: "POST",
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              symbol: sym,
              amount: amt,
              callerAddress: connectedWallet || undefined,
            }),
          });
          if (!res.ok) return;
          const data = await res.json();
          if (!cancelled) setSplitPreview(data);
        } catch {
          if (!cancelled) setSplitPreview(null);
        }
      })();
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeAutopilotToken?.symbol, stakeAmount, connectedWallet, pools]);

  useEffect(() => {
    const sym = activeAutopilotToken?.symbol;
    if (!sym) return;
    if (prevInvestSymbolRef.current !== sym) {
      const bal = activeAutopilotToken.walletBalance;
      if (bal > 0.003) {
        const spendable = sym === "ETH" ? Math.max(0, bal - 0.002) : bal;
        const half = spendable * 0.5;
        setStakeAmount(
          sym === "ETH" || sym === "WETH" || sym === "WBTC"
            ? Math.max(0.001, half).toFixed(4)
            : half >= 1
              ? half.toFixed(2)
              : half.toFixed(4)
        );
      } else {
        setStakeAmount("");
      }
      prevInvestSymbolRef.current = sym;
    }
  }, [activeAutopilotToken]);

  const stakedPools = useMemo(
    () =>
      connectedWallet
        ? pools.filter((p) => p.userStaked > 0 || (p.autopilotStandby ?? 0) > 0)
        : [],
    [pools, connectedWallet]
  );

  const investedByToken = useMemo(() => {
    const map = new Map<
      string,
      {
        symbol: string;
        totalHeld: number;
        deployedAmt: number;
        standbyAmt: number;
        directAmt: number;
        apyBps: number;
        severity: "SAFE" | "WARNING" | "CRITICAL";
        triggeredGuards: TriggeredGuardId[];
        reason: string;
        pools: LivePool[];
      }
    >();
    for (const p of stakedPools) {
      const sym = p.symbol.toUpperCase();
      const deployedAmt = p.autopilotDeployed ?? 0;
      const standbyAmt = p.autopilotStandby ?? 0;
      const directAmt = p.directStaked ?? p.userStaked;
      const held = p.userStaked + standbyAmt;
      const existing = map.get(sym);
      if (!existing) {
        map.set(sym, {
          symbol: sym,
          totalHeld: held,
          deployedAmt,
          standbyAmt,
          directAmt,
          apyBps: p.apyBps,
          severity: p.severity,
          triggeredGuards: [...(p.triggeredGuards ?? [])],
          reason: p.reason,
          pools: [p],
        });
      } else {
        existing.totalHeld += held;
        existing.deployedAmt += deployedAmt;
        existing.standbyAmt += standbyAmt;
        existing.directAmt += directAmt;
        existing.apyBps = Math.max(existing.apyBps, p.apyBps);
        if (p.severity === "CRITICAL") existing.severity = "CRITICAL";
        else if (p.severity === "WARNING" && existing.severity === "SAFE") {
          existing.severity = "WARNING";
        }
        existing.pools.push(p);
      }
    }
    return Array.from(map.values());
  }, [stakedPools]);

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
        if ((b.userStaked > 0) !== (a.userStaked > 0)) return b.userStaked - a.userStaked;
        if (b.riskAdjustedScore !== a.riskAdjustedScore) {
          return b.riskAdjustedScore - a.riskAdjustedScore;
        }
        return b.apyBps - a.apyBps;
      });
  }, [pools, protocolFilter, healthFilter, searchQuery]);

  const protocolsList = useMemo(
    () => ["ALL", ...Array.from(new Set(pools.map((p) => p.protocol)))],
    [pools]
  );

  const handleStakePool = async (poolId?: string) => {
    setBusyAction(poolId ? `stake-${poolId}` : "stake-auto");
    setActionBanner(null);
    const parsedAmount = Number(stakeAmount);
    const targetPool = poolId ? pools.find((p) => p.poolId === poolId) : activeInvestPool;
    const isTargetVolatile =
      targetPool?.symbol?.toUpperCase() === "WETH" ||
      targetPool?.symbol?.toUpperCase() === "ETH" ||
      targetPool?.symbol?.toUpperCase() === "WBTC";
    const mismatchWithActive =
      Boolean(poolId && targetPool && activeInvestPool && targetPool.symbol !== activeInvestPool.symbol);
    const effectiveAmount =
      !Number.isFinite(parsedAmount) || parsedAmount <= 0
        ? undefined
        : mismatchWithActive || (isTargetVolatile && parsedAmount >= 5)
          ? undefined
          : parsedAmount;

    try {
      if (connectedWallet) {
        const eth = getEthereumProvider();
        if (!eth) throw new Error("Connected wallet provider missing.");

        const prepRes = await fetch(`${AGENT_URL}/api/stake/prepare`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            callerAddress: connectedWallet,
            poolId,
            amount: effectiveAmount,
            enableAutoExitGuard,
          }),
        });
        const prep = await prepRes.json();
        if (!prepRes.ok) {
          setActionBanner({
            tone: "error",
            title: "Investment Blocked for Safety",
            detail: prep.error || "Unable to prepare your deposit transaction.",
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
            title: `Approve in Your Wallet (${reqItem.step})`,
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
        void fetchConnectedEthBalance(connectedWallet);
        setActionBanner({
          tone: "success",
          title: `Invested ${prep.amountStaked} ${prep.symbol} safely`,
          detail: `Deposited into ${prep.poolName}.${enableAutoExitGuard ? " 24/7 Auto-Exit protection is enabled." : ""}`,
          etherscanUrl: lastTxHash ? `https://sepolia.etherscan.io/tx/${lastTxHash}` : undefined,
        });
        return;
      }

      const res = await fetch(`${AGENT_URL}/api/stake/auto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poolId,
          amount: effectiveAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "Investment Blocked for Safety",
          detail: data.error || "Unable to complete deposit right now.",
        });
        return;
      }
      if (data.state) applyAgentState(data.state);
      void fetchPnlLedger();
      setActionBanner({
        tone: "success",
        title: `Invested ${data.stakeResult.amountStaked} ${data.stakeResult.symbol} safely`,
        detail: `Placed into ${data.stakeResult.poolName}. Updated balance: ${data.stakeResult.updatedStakedBalance.toFixed(4)} ${data.stakeResult.symbol}.`,
        etherscanUrl: data.stakeResult.etherscanUrl,
        hashscanUrl: data.audit?.hashscanUrl,
      });
    } catch (err) {
      if (connectedWallet) {
        setActionBanner({
          tone: "error",
          title: "Wallet Transaction Failed",
          detail: err instanceof Error ? err.message : "Transaction cancelled or reverted.",
        });
      } else {
        setActionBanner({
          tone: "info",
          title: "Local Guardian Server Needed for Live Deposits",
          detail:
            "You are viewing live blockchain rates. To send real deposits, start the local agent server on port 4020 (or connect your wallet once the agent is running).",
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleWithdrawPool = async (poolId?: string) => {
    if (connectedWallet && !poolId) {
      await handleAutopilotWithdraw("ALL");
      return;
    }
    const targetPool = poolId ? pools.find((p) => p.poolId === poolId) : undefined;
    if (
      connectedWallet &&
      targetPool &&
      (targetPool.autopilotDeployed ?? 0) + (targetPool.autopilotStandby ?? 0) > 0 &&
      (targetPool.directStaked ?? 0) === 0
    ) {
      await handleAutopilotWithdraw(targetPool.symbol);
      return;
    }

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
            title: "Withdrawal Failed",
            detail: prep.error || "Unable to prepare withdrawal.",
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
        void fetchConnectedEthBalance(connectedWallet);
        setActionBanner({
          tone: "success",
          title: `Withdrew ${prep.stakedAmount.toFixed(4)} ${prep.symbol} to Your Wallet`,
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
          title: "Withdrawal Failed",
          detail: data.error || "Unable to withdraw right now.",
        });
        return;
      }
      if (data.state) applyAgentState(data.state);
      void fetchPnlLedger();
      const withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals : [];
      const first = withdrawals[0];
      if (withdrawals.length > 1) {
        setActionBanner({
          tone: "success",
          title: `Withdrew from ${withdrawals.length} Vaults to Safety`,
          detail: withdrawals
            .map(
              (w: { amountWithdrawn?: number; symbol?: string; poolName?: string }) =>
                `${Number(w.amountWithdrawn ?? 0).toFixed(4)} ${w.symbol ?? ""} (${w.poolName ?? ""})`
            )
            .join(" · "),
          etherscanUrl: first?.etherscanUrl,
          hashscanUrl: first?.audit?.hashscanUrl,
        });
      } else if (first) {
        setActionBanner({
          tone: "success",
          title: `Withdrew ${first.amountWithdrawn.toFixed(4)} ${first.symbol} to Safety`,
          detail: first.detail,
          etherscanUrl: first.etherscanUrl,
          hashscanUrl: first.audit?.hashscanUrl,
        });
      }
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Local Guardian Server Needed",
        detail: err instanceof Error ? err.message : "Failed to connect to local agent.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutopilotInvest = async (overrideSymbol?: string, overrideAmount?: number) => {
    const symbol = (overrideSymbol ?? activeAutopilotToken?.symbol ?? "").trim();
    const amount = overrideAmount ?? Number(stakeAmount);
    if (!symbol || !Number.isFinite(amount) || amount <= 0) {
      setActionBanner({
        tone: "error",
        title: "Enter Investment Amount",
        detail: "Choose a token and enter an amount greater than 0.",
      });
      return;
    }

    if (!connectedWallet) {
      await connectBrowserWallet();
      return;
    }

    const eth = getEthereumProvider();
    if (!eth) {
      setActionBanner({
        tone: "error",
        title: "MetaMask Not Found",
        detail: "Install or unlock MetaMask to sign your deposit.",
      });
      return;
    }

    setBusyAction(`autopilot-invest-${symbol}`);
    setActionBanner(null);
    try {
      const prepRes = await fetch(`${AGENT_URL}/api/autopilot/prepare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callerAddress: connectedWallet, symbol, amount }),
      });
      const prep = await prepRes.json();
      if (!prepRes.ok) {
        setActionBanner({
          tone: "error",
          title: "Cannot Start Autopilot",
          detail: prep.error || "Unable to prepare transaction.",
        });
        return;
      }

      for (const reqItem of prep.txRequests as Array<{
        step: string;
        label: string;
        to: string;
        data: string;
        valueHex: string;
      }>) {
        setActionBanner({
          tone: "info",
          title: "Confirm Once in MetaMask",
          detail: `${reqItem.label}. Everything else (routing, deployment & 24/7 guardrails) runs automatically.`,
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
      }

      setActionBanner({
        tone: "info",
        title: "AI Agent Deploying Your Funds...",
        detail: prep.aiSummary || `Selecting safest pool for ${symbol} and logging proof on Hedera.`,
      });

      const execRes = await fetch(`${AGENT_URL}/api/autopilot/invest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callerAddress: connectedWallet,
          symbol,
          amount,
          mode: prep.mode,
        }),
      });
      const execData = await execRes.json();
      if (!execRes.ok) {
        setActionBanner({
          tone: "error",
          title: "AI Allocation Failed",
          detail: execData.error || "Agent deployment reverted.",
        });
        return;
      }

      if (execData.state) applyAgentState(execData.state);
      void fetchConnectedEthBalance(connectedWallet);
      void fetchPnlLedger();
      setActionBanner({
        tone: "success",
        title: `AI Autopilot Active: ${execData.investResult.amount} ${execData.investResult.symbol}`,
        detail: execData.investResult.detail,
        etherscanUrl: execData.investResult.etherscanUrl,
        hashscanUrl: execData.audit?.hashscanUrl,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Autopilot Stopped",
        detail: err instanceof Error ? err.message : "MetaMask signature rejected or transaction failed.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutopilotWithdraw = async (symbol: string, exactAmount?: number) => {
    if (!connectedWallet) {
      await handleWithdrawPool();
      return;
    }

    setBusyAction(`autopilot-withdraw-${symbol}`);
    setActionBanner(null);
    try {
      const res = await fetch(`${AGENT_URL}/api/autopilot/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callerAddress: connectedWallet,
          symbol,
          amount: exactAmount,
          unwrapEth: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "Withdraw Failed",
          detail: data.error || "Unable to withdraw funds.",
        });
        return;
      }

      let lastFallbackHash: string | undefined;
      const fallbacks = Array.isArray(data.fallbackTxRequests) ? data.fallbackTxRequests : [];
      if (fallbacks.length > 0) {
        const eth = getEthereumProvider();
        if (eth) {
          for (const reqItem of fallbacks as Array<{
            label: string;
            to: string;
            data: string;
            valueHex: string;
          }>) {
            setActionBanner({
              tone: "info",
              title: "Confirm Legacy Position Exit in MetaMask",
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
            lastFallbackHash = txHash;
          }
          await syncLivePools(true, connectedWallet);
        }
      } else if (data.state) {
        applyAgentState(data.state);
      }

      void fetchConnectedEthBalance(connectedWallet);
      void fetchPnlLedger();

      const withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals : [];
      const first = withdrawals[0];
      if (withdrawals.length > 0) {
        const totalWithdrawn = withdrawals.reduce(
          (acc: number, item: { amountWithdrawn?: number }) => acc + Number(item.amountWithdrawn ?? 0),
          0
        );
        setActionBanner({
          tone: "success",
          title: `Withdrew ${totalWithdrawn.toFixed(4)} ${symbol === "ALL" ? "Total Funds" : symbol} to MetaMask`,
          detail: first?.detail || "Funds transferred directly back to your wallet.",
          etherscanUrl: first?.etherscanUrl || (lastFallbackHash ? `https://sepolia.etherscan.io/tx/${lastFallbackHash}` : undefined),
          hashscanUrl: first?.audit?.hashscanUrl,
        });
      } else if (lastFallbackHash) {
        setActionBanner({
          tone: "success",
          title: `Withdrew ${symbol} to Your MetaMask`,
          detail: "Completed direct pool withdrawal straight to your wallet.",
          etherscanUrl: `https://sepolia.etherscan.io/tx/${lastFallbackHash}`,
        });
      } else {
        setActionBanner({
          tone: "error",
          title: "Withdrawal Could Not Execute",
          detail: "No transaction was returned for this position. Please refresh pools and try again.",
        });
      }
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Withdraw Failed",
        detail: err instanceof Error ? err.message : "Could not settle withdrawal.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleMintTestTokens = async (symbol: string) => {
    if (!connectedWallet) return;
    setBusyAction(`faucet-${symbol}`);
    setActionBanner(null);
    try {
      const res = await fetch(`${AGENT_URL}/api/autopilot/faucet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callerAddress: connectedWallet, symbol }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({
          tone: "error",
          title: "Test Token Mint Failed",
          detail: data.error || "Unable to mint Sepolia testnet tokens.",
        });
        return;
      }
      if (data.state) applyAgentState(data.state);
      const src = data.faucet.sourceAccount
        ? `Transferred from Treasury ${String(data.faucet.sourceAccount).slice(0, 6)}...${String(data.faucet.sourceAccount).slice(-4)}. `
        : "";
      setActionBanner({
        tone: "success",
        title: `Sent ${data.faucet.amount} ${data.faucet.symbol} to Your MetaMask`,
        detail: `${src}Agent covered Sepolia gas. Ready to invest with 1 confirmation.`,
        etherscanUrl: data.faucet.etherscanUrl,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Test Token Mint Failed",
        detail: err instanceof Error ? err.message : "Agent unreachable.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveTreasuryFaucet = async () => {
    if (!connectedWallet) return;
    const eth = getEthereumProvider();
    if (!eth) return;
    setBusyAction("approve-treasury");
    setActionBanner(null);
    try {
      const prepRes = await fetch(`${AGENT_URL}/api/treasury/prepare-approve`, {
        method: "POST",
      });
      const prep = await prepRes.json();
      if (!prepRes.ok) {
        setActionBanner({
          tone: "error",
          title: "Treasury Approval Failed",
          detail: prep.error || "Could not prepare approve transaction.",
        });
        return;
      }
      const txHash = (await eth.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: connectedWallet,
            to: prep.to,
            data: prep.data,
            value: prep.valueHex,
          },
        ],
      })) as string;
      await waitForEvmReceipt(eth, txHash);
      setActionBanner({
        tone: "success",
        title: "Treasury Faucet Authorized",
        detail: `Treasury (${connectedWallet.slice(0, 6)}...${connectedWallet.slice(-4)}) can now dispense mUSDC directly to any user via the faucet button.`,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        title: "Treasury Approval Cancelled",
        detail: err instanceof Error ? err.message : "Transaction rejected.",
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
          title: "Safety Lock Check Failed",
          detail: data.error || "Request failed",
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
    } catch {
      setGuardrailTrace({
        kind: "REJECTED",
        title: "Local Guardian Server Offline",
        detail:
          "Start the local agent on port 4020 with your Sepolia key to send a live test transaction.",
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
          title: "Safety Check Payment Failed",
          detail: data.error || "Unable to complete payment",
        });
        return;
      }
      await fetchPnlLedger();
      await syncLivePools(false);
      const paidHbar = data.revenueEntry?.amountHbar ?? capabilities?.x402PriceHbar;
      setActionBanner({
        tone: "success",
        title: paidHbar != null
          ? `Paid Safety Check Completed (${paidHbar} HBAR)`
          : "Paid Safety Check Completed",
        detail: `Recorded on Hedera (${data.txId || data.settlementMode}).`,
        hashscanUrl: data.hashscanUrl,
      });
    } catch {
      setActionBanner({
        tone: "info",
        title: "Local Guardian Server Needed",
        detail: "Start the local agent on port 4020 to settle live Hedera x402 payments.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveEns = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ensInput.trim()) return;
    setEnsLoading(true);
    try {
      const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(ensInput.trim())}`);
      const data = (await res.json()) as EnsResolution;
      setEnsResult(data);
      if (data.records?.bloxchainAccount) setBloxchainAccount(data.records.bloxchainAccount);
      if (data.records?.hederaAccount) setHederaAccount(data.records.hederaAccount);
      if (data.resolvedAddress) {
        setAgentSepoliaAccount(data.resolvedAddress);
      }
    } finally {
      setEnsLoading(false);
    }
  };

  const parsedStakeNum = Number(stakeAmount);
  const estAnnualEarnings =
    splitPreview && splitPreview.totalAmount === parsedStakeNum
      ? splitPreview.totalEstimatedAnnualYield
      : activeAutopilotToken && Number.isFinite(parsedStakeNum) && parsedStakeNum > 0
        ? (parsedStakeNum * (activeAutopilotToken.apyBps / 100)) / 100
        : 0;

  return (
    <div className="min-h-screen flex flex-col text-[var(--text)]">
      <AppleNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        connectedWallet={connectedWallet}
        onConnectWallet={() => void connectBrowserWallet()}
        onDisconnectWallet={() => void disconnectBrowserWallet()}
        agentOnline={agentOnline}
        loadingPools={loadingPools}
        onRefreshRates={() => void syncLivePools(true)}
        busy={busyAction !== null}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {actionBanner && (
          <div
            className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4 text-[13px] anim-tab ${
              actionBanner.tone === "error"
                ? "bg-[var(--err-bg)] border-[var(--err-border)] text-[var(--text)]"
                : actionBanner.tone === "success"
                  ? "bg-[var(--ok-bg)] border-[var(--ok-border)] text-[var(--text)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text)]"
            }`}
          >
            <div>
              <p
                className={`font-semibold text-[14px] ${
                  actionBanner.tone === "error"
                    ? "text-[var(--err-text)]"
                    : actionBanner.tone === "success"
                      ? "text-[var(--ok-text)]"
                      : "text-[var(--text)]"
                }`}
              >
                {actionBanner.title}
              </p>
              <p className="mt-0.5 text-[13px] opacity-85">{actionBanner.detail}</p>
            </div>
            <div className="flex items-center gap-3 text-[13px] font-medium">
              {actionBanner.etherscanUrl && (
                <a
                  href={actionBanner.etherscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-2"
                >
                  View Receipt <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
              {actionBanner.hashscanUrl && (
                <a
                  href={actionBanner.hashscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-2"
                >
                  Hedera Proof <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* OVERVIEW TAB — Clean Minimalist Workspace */}
        {activeTab === "overview" && (
          <div className="space-y-6 anim-tab">
            {/* Compact Top Header Strip */}
            <section className="mono-card rounded-2xl px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 anim-rise">
              <div className="space-y-1 max-w-xl">
                <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] text-[var(--text)]">
                  Smart savings that protect themselves.
                </h1>
                <p className="text-[14px] text-[var(--muted)]">
                  Pick a token and amount—AI splits across safe pools for maximum yield and exits
                  automatically on crashes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] tabular-nums shrink-0">
                <span className="px-3 py-1.5 rounded-full mono-subcard text-[var(--text)]">
                  <strong>{loadingPools && pools.length === 0 ? "..." : pools.length}</strong> Vaults Live
                </span>
                {bestStakeablePool && (
                  <span className="px-3 py-1.5 rounded-full status-ok-pill font-medium">
                    Top Safe APY: {(bestStakeablePool.apyBps / 100).toFixed(2)}% ({bestStakeablePool.symbol})
                  </span>
                )}
              </div>
            </section>

            {/* Band 2: Zero-Friction AI Autopilot Workspace ("Invest" + "Your AI-Managed Funds") */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Pure Token & Amount Selector — AI Handles Everything Else */}
              <section className="lg:col-span-6 mono-card mono-card-interactive rounded-2xl p-6 flex flex-col justify-between gap-5 anim-rise anim-d1">
                <div className="space-y-4">
                  <div>
                    <h2 className="text-[19px] font-semibold text-[var(--text)] tracking-tight">
                      1. Choose Token &amp; Amount to Invest
                    </h2>
                    <p className="text-[13px] text-[var(--muted)] mt-0.5">
                      AI automatically splits deposits across pools to maximize yield and protects 24/7.
                    </p>
                  </div>

                  {!connectedWallet ? (
                    <div className="p-6 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] text-center space-y-3">
                      <Wallet className="w-8 h-8 text-[var(--text)] mx-auto icon-lift" />
                      <div className="text-[16px] font-semibold text-[var(--text)]">
                        Connect Your MetaMask Wallet
                      </div>
                      <p className="text-[13px] text-[var(--muted)] max-w-sm mx-auto">
                        Once connected, we read your live token balances automatically—just select
                        how much to invest with one confirmation.
                      </p>
                      <button
                        type="button"
                        onClick={() => void connectBrowserWallet()}
                        className="h-10 px-6 rounded-full mono-btn-primary text-[14px] font-medium inline-flex items-center gap-2"
                      >
                        <Wallet className="w-4 h-4" />
                        Connect MetaMask
                      </button>
                    </div>
                  ) : activeAutopilotToken ? (
                    <div className="space-y-4">
                      {/* Token Picker (Aggregated by Token — No Protocol / Pool Confusion) */}
                      <div className="p-3.5 rounded-xl mono-subcard space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--muted)]">
                          <label htmlFor="autopilot-token-select" className="font-medium text-[var(--text)]">
                            Select Token from MetaMask
                          </label>
                          <span className="tabular-nums">
                            In MetaMask:{" "}
                            <strong className="text-[var(--text)]">
                              {formatWalletBal(activeAutopilotToken.walletBalance)}{" "}
                              {activeAutopilotToken.symbol}
                            </strong>
                            {activeAutopilotToken.symbol !== "ETH" && sepoliaBalance ? (
                              <span className="text-[var(--faint)]"> · {sepoliaBalance} ETH</span>
                            ) : null}
                          </span>
                        </div>
                        <select
                          id="autopilot-token-select"
                          value={activeAutopilotToken.symbol}
                          onChange={(e) => {
                            prevInvestSymbolRef.current = null;
                            setSelectedTokenSymbol(e.target.value);
                          }}
                          className="w-full h-10 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] px-4 text-[14px] font-medium text-[var(--text)] focus:outline-none focus:border-[var(--border-highlight)]"
                        >
                          {autopilotTokens.map((tok) => (
                            <option key={tok.symbol} value={tok.symbol}>
                              {tok.symbol} · Balance: {formatWalletBal(tok.walletBalance)}{" "}
                              {tok.bestSafePool
                                ? `(${(tok.apyBps / 100).toFixed(2)}% AI yield)`
                                : "(Safe Vault Standby)"}
                            </option>
                          ))}
                        </select>

                        {activeAutopilotToken.symbol !== "ETH" && (
                          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                            <span className="text-[var(--faint)]">
                              {activeAutopilotToken.walletBalance <= 0
                                ? `Balance is 0 ${activeAutopilotToken.symbol} in MetaMask.`
                                : treasuryAddress &&
                                    activeAutopilotToken.fallbackPool.protocol === "GuardedYieldPool"
                                  ? `Treasury: ${treasuryAddress.slice(0, 6)}...${treasuryAddress.slice(-4)}`
                                  : "Need more test tokens?"}
                            </span>
                            <div className="flex items-center gap-3">
                              {treasuryAddress &&
                                connectedWallet &&
                                treasuryAddress.toLowerCase() === connectedWallet.toLowerCase() &&
                                activeAutopilotToken.fallbackPool.protocol === "GuardedYieldPool" && (
                                  <button
                                    type="button"
                                    onClick={() => void handleApproveTreasuryFaucet()}
                                    disabled={busyAction !== null}
                                    className="text-[var(--ok-text)] font-medium hover:underline underline-offset-4 disabled:opacity-45"
                                  >
                                    {busyAction === "approve-treasury"
                                      ? "Authorizing..."
                                      : "Authorize Treasury Faucet"}
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => void handleMintTestTokens(activeAutopilotToken.symbol)}
                                disabled={busyAction !== null}
                                className="text-[var(--text)] font-medium hover:underline underline-offset-4 disabled:opacity-45"
                              >
                                {busyAction === `faucet-${activeAutopilotToken.symbol}`
                                  ? "Sending tokens..."
                                  : activeAutopilotToken.fallbackPool.protocol === "GuardedYieldPool"
                                    ? `Get ${activeAutopilotToken.symbol} from Treasury`
                                    : `Get free Sepolia ${activeAutopilotToken.symbol}`}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Percentage of Total Wallet Funds Pills */}
                      {activeAutopilotToken.walletBalance > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {[0.25, 0.5, 0.75, 1].map((pct) => {
                            const spendable =
                              activeAutopilotToken.symbol === "ETH"
                                ? Math.max(0, activeAutopilotToken.walletBalance - 0.002)
                                : activeAutopilotToken.walletBalance;
                            const valNum = spendable * pct;
                            const formatted =
                              activeAutopilotToken.symbol === "ETH" ||
                              activeAutopilotToken.symbol === "WETH" ||
                              activeAutopilotToken.symbol === "WBTC"
                                ? valNum.toFixed(4)
                                : valNum >= 1
                                  ? valNum.toFixed(2)
                                  : valNum.toFixed(4);
                            return (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setStakeAmount(formatted)}
                                className={`h-9 px-4 rounded-full text-[13px] tabular-nums transition-colors ${
                                  stakeAmount === formatted
                                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                                    : "mono-btn-secondary"
                                }`}
                              >
                                {pct === 1 ? "MAX (100%)" : `${Math.round(pct * 100)}%`}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Custom Total Amount + AI Routing Status Preview */}
                      <div className="p-4 rounded-xl mono-subcard space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <label
                            htmlFor="simple-stake-input"
                            className="text-[13px] font-medium text-[var(--text)]"
                          >
                            Total funds to invest
                          </label>
                          <div className="flex items-center h-9 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] px-3.5 focus-within:border-[var(--border-highlight)]">
                            <input
                              id="simple-stake-input"
                              type="number"
                              min="0.0001"
                              step="any"
                              value={stakeAmount}
                              onChange={(e) => setStakeAmount(e.target.value)}
                              className="w-24 bg-transparent text-[14px] font-semibold text-[var(--text)] tabular-nums focus:outline-none"
                            />
                            <span className="text-[13px] text-[var(--muted)]">
                              {activeAutopilotToken.symbol}
                            </span>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--rule)] flex items-center justify-between text-[13px] tabular-nums">
                          <span className="text-[var(--muted)]">Estimated yearly AI yield</span>
                          <span className="font-semibold text-[var(--text)]">
                            +{estAnnualEarnings > 0 && estAnnualEarnings < 1
                              ? estAnnualEarnings.toFixed(4)
                              : estAnnualEarnings.toFixed(2)}{" "}
                            {activeAutopilotToken.symbol} / year
                          </span>
                        </div>
                      </div>

                      {/* Clean AI Allocation Plan Preview */}
                      <div className="rounded-xl mono-subcard p-3.5 text-[12px] text-[var(--muted)] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)]">
                            <ShieldCheck
                              className={`w-4 h-4 shrink-0 ${
                                activeAutopilotToken.bestSafePool ? "text-[var(--ok-text)]" : "text-[var(--text)]"
                              }`}
                            />
                            {splitPreview
                              ? splitPreview.strategy === "MULTI_POOL_SPLIT"
                                ? `AI Multi-Pool Split`
                                : splitPreview.strategy === "SINGLE_POOL_OPTIMAL"
                                  ? `Optimal Safe Pool`
                                  : `Safe Standby`
                              : activeAutopilotToken.bestSafePool
                                ? "Enter amount to preview AI split"
                                : "Safe Vault Standby"}
                          </span>
                          {splitPreview && (
                            <span className="tabular-nums font-medium text-[var(--text)]">
                              {(splitPreview.blendedApyBps / 100).toFixed(2)}% net APY
                            </span>
                          )}
                        </div>
                        {splitPreview && splitPreview.allocations.length > 0 && (
                          <div className="pt-2 border-t border-[var(--rule)] space-y-1.5 tabular-nums">
                            {splitPreview.allocations.map((a) => (
                              <div
                                key={a.poolId}
                                className="flex items-center justify-between gap-2 text-[12px]"
                              >
                                <span className="truncate text-[var(--text)] font-medium">
                                  {a.sharePct}% &rarr; {a.poolName}
                                </span>
                                <span className="shrink-0 text-[var(--muted)]">
                                  {a.amount.toFixed(2)} {activeAutopilotToken.symbol}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleAutopilotInvest()}
                        disabled={busyAction !== null}
                        className="w-full h-11 rounded-full mono-btn-primary text-[14px] font-medium disabled:opacity-45"
                      >
                        {busyAction?.startsWith("autopilot-invest-")
                          ? "Confirming & Deploying via AI..."
                          : `Invest ${stakeAmount || "0"} ${activeAutopilotToken.symbol} with AI Autopilot`}
                      </button>
                    </div>
                  ) : (
                    <div className="p-5 rounded-xl mono-subcard text-[14px] text-[var(--muted)]">
                      {loadingPools
                        ? "Scanning live tokens..."
                        : "Waiting for network discovery."}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
                  <span>Auto-rebalanced &amp; guarded 24/7</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("vaults")}
                    className="text-[var(--text)] font-medium hover:underline underline-offset-4"
                  >
                    All vaults &rarr;
                  </button>
                </div>
              </section>

              {/* Right: Token-Aggregated AI Managed Funds & 1-Click Withdraw */}
              <section className="lg:col-span-6 mono-card mono-card-interactive rounded-2xl p-6 flex flex-col justify-between gap-5 anim-rise anim-d2">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-[20px] font-semibold text-[var(--text)] tracking-tight">
                        2. Your AI-Managed Funds
                      </h2>
                      <p className="text-[14px] text-[var(--muted)] mt-1">
                        Just choose how much to withdraw—AI settles everything straight back to MetaMask.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {investedByToken.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleAutopilotWithdraw("ALL")}
                          disabled={busyAction !== null}
                          className="h-7 px-3 rounded-full status-err-pill text-[12px] font-medium hover:opacity-85 transition-opacity disabled:opacity-45"
                        >
                          {busyAction === "autopilot-withdraw-ALL" ? "Withdrawing..." : "Withdraw All"}
                        </button>
                      )}
                      <span
                        className={`px-3 py-1 rounded-full text-[12px] font-medium ${
                          investedByToken.length > 0
                            ? "status-ok-pill"
                            : "bg-[var(--surface-muted)] text-[var(--muted)] border border-[var(--border-subtle)]"
                        }`}
                      >
                        {investedByToken.length} {investedByToken.length === 1 ? "Token" : "Tokens"}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const latestStakeMs = monitorEvents
                      .filter((ev) => ev.type === "STAKE")
                      .reduce((max, ev) => Math.max(max, ev.timestampMs), 0);
                    const recentRescues = monitorEvents
                      .filter(
                        (ev) =>
                          ev.type === "AUTO_EMERGENCY_EXIT" &&
                          !dismissedRescueIds.includes(ev.id) &&
                          ev.timestampMs >= latestStakeMs &&
                          rescueNowMs - ev.timestampMs <= 90_000
                      )
                      .slice(0, 3);
                    if (recentRescues.length === 0) return null;
                    return (
                      <div className="p-4 rounded-xl bg-[var(--ok-bg)] border border-[var(--ok-border)] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--ok-text)]">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            AI Auto-Rescue Saved Your Funds
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full status-ok-pill text-[11px] font-medium">
                              Returned to MetaMask
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDismissedRescueIds((prev) => [
                                  ...prev,
                                  ...recentRescues.map((r) => r.id),
                                ])
                              }
                              aria-label="Dismiss rescue notification"
                              className="p-1 rounded-full hover:bg-[var(--surface)] text-[var(--ok-text)] transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {recentRescues.map((ev) => (
                            <div
                              key={ev.id}
                              className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-[12px] space-y-1"
                            >
                              <div className="font-medium text-[var(--text)]">
                                {ev.poolName ? `Exited ${ev.poolName}` : "Autonomous Emergency Rescue"}
                              </div>
                              <div className="text-[var(--muted)]">{ev.message}</div>
                              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                {ev.txHash && (
                                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[var(--surface-solid)] border border-[var(--border-subtle)] text-[var(--text)]">
                                    Tx: {ev.txHash.slice(0, 10)}...{ev.txHash.slice(-6)}
                                  </span>
                                )}
                                {ev.etherscanUrl && (
                                  <a
                                    href={ev.etherscanUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-[var(--text)] underline underline-offset-2"
                                  >
                                    View Etherscan Withdraw Proof <ArrowUpRight className="w-3 h-3" />
                                  </a>
                                )}
                                {ev.hcsHashscanUrl && (
                                  <a
                                    href={ev.hcsHashscanUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-[var(--text)] underline underline-offset-2"
                                  >
                                    Hedera HCS Audit <ArrowUpRight className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {investedByToken.length > 0 ? (
                    <div className="space-y-3">
                      {investedByToken.map((item) => {
                        const isCrit = item.severity === "CRITICAL";
                        const isWarn = item.severity === "WARNING" && !isCrit;
                        const activeGuard = item.triggeredGuards[0];
                        const currentWInput = withdrawAmounts[item.symbol] ?? "";
                        const parsedW = Number(currentWInput);
                        const exactWithdraw =
                          Number.isFinite(parsedW) && parsedW > 0 && parsedW < item.totalHeld
                            ? parsedW
                            : undefined;
                        return (
                          <div
                            key={item.symbol}
                            className={`p-4 rounded-xl border space-y-3 transition-colors ${
                              isCrit
                                ? "border-[var(--err-border)] bg-[var(--err-bg)]"
                                : isWarn
                                  ? "border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)]"
                                  : "border-[var(--border-subtle)] bg-[var(--surface-muted)]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[16px] font-semibold text-[var(--text)]">
                                    {item.totalHeld.toFixed(4)} {item.symbol}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
                                      isCrit
                                        ? "status-err-pill"
                                        : isWarn
                                          ? "border border-dashed border-[var(--border-highlight)] text-[var(--text)]"
                                          : "status-ok-pill"
                                    }`}
                                  >
                                    {item.standbyAmt > 0 && item.deployedAmt === 0 && item.directAmt === 0
                                      ? "Safe Vault Standby"
                                      : isCrit
                                        ? "Danger — Auto-Exiting"
                                        : isWarn
                                          ? "Watch Closely"
                                          : "AI Guarded"}
                                  </span>
                                  {activeGuard && (
                                    <span className="px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--muted)] text-[11px] font-medium">
                                      {GUARD_LABELS[activeGuard]}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[13px] text-[var(--muted)] mt-1 tabular-nums">
                                  {item.deployedAmt + item.directAmt > 0
                                    ? `Earning ${(item.apyBps / 100).toFixed(2)}% APY (${(
                                        item.deployedAmt + item.directAmt
                                      ).toFixed(4)} deployed)`
                                    : ""}
                                  {item.standbyAmt > 0
                                    ? `${item.deployedAmt + item.directAmt > 0 ? " · " : ""}${item.standbyAmt.toFixed(4)} in Safe Standby`
                                    : ""}
                                </p>
                                {item.pools.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1.5 tabular-nums">
                                    {item.pools.map((p) => (
                                      <span
                                        key={p.poolId}
                                        className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text)]"
                                      >
                                        {p.poolName}:{" "}
                                        <strong>
                                          {p.userStaked.toFixed(4)} {p.symbol}
                                        </strong>{" "}
                                        <span className="text-[var(--muted)]">
                                          ({(p.apyBps / 100).toFixed(2)}% APY)
                                        </span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Simple Withdraw Amount Controls */}
                            <div className="pt-2.5 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {[0.25, 0.5, 1].map((pct) => {
                                  const v = (item.totalHeld * pct).toFixed(4);
                                  return (
                                    <button
                                      key={pct}
                                      type="button"
                                      onClick={() =>
                                        setWithdrawAmounts((prev) => ({
                                          ...prev,
                                          [item.symbol]: pct === 1 ? "" : v,
                                        }))
                                      }
                                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium tabular-nums transition-colors ${
                                        (pct === 1 && !currentWInput) || currentWInput === v
                                          ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                                          : "bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--text)]"
                                      }`}
                                    >
                                      {pct === 1 ? "ALL" : `${Math.round(pct * 100)}%`}
                                    </button>
                                  );
                                })}
                                <input
                                  type="number"
                                  min="0.0001"
                                  step="any"
                                  placeholder="Full amount"
                                  value={currentWInput}
                                  onChange={(e) =>
                                    setWithdrawAmounts((prev) => ({
                                      ...prev,
                                      [item.symbol]: e.target.value,
                                    }))
                                  }
                                  className="w-24 h-7 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[12px] text-[var(--text)] tabular-nums focus:outline-none focus:border-[var(--border-highlight)]"
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() => void handleAutopilotWithdraw(item.symbol, exactWithdraw)}
                                disabled={busyAction !== null}
                                className="h-9 px-4 rounded-full status-err-pill text-[13px] font-medium hover:opacity-85 transition-opacity disabled:opacity-45"
                              >
                                {busyAction === `autopilot-withdraw-${item.symbol}`
                                  ? "Withdrawing..."
                                  : exactWithdraw
                                    ? `Withdraw ${exactWithdraw} ${item.symbol}`
                                    : `Withdraw All ${item.symbol}`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-6 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] text-center space-y-2">
                        <ShieldCheck className="w-7 h-7 text-[var(--text)] mx-auto icon-lift" />
                        <div className="text-[15px] font-semibold text-[var(--text)]">
                          {connectedWallet
                            ? "No active deposits yet"
                            : "Connect MetaMask to view your funds"}
                        </div>
                        <p className="text-[13px] text-[var(--muted)] max-w-sm mx-auto">
                          {connectedWallet
                            ? "Invest any token on the left—AI splits it safely and protects it 24/7."
                            : "Your live on-chain positions, pool splits, and 1-click withdrawals appear here."}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[var(--text)]" />
                    Non-custodial Vault: withdrawals only return to your wallet
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("demo")}
                    className="text-[var(--text)] font-medium hover:underline underline-offset-4"
                  >
                    Simulate Pool Crash (Live Demo) &rarr;
                  </button>
                </div>
              </section>
            </div>

            {/* Band 3: Top Vaults at a Glance */}
            <section className="mono-card rounded-2xl p-6 space-y-4 anim-rise anim-d3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-semibold text-[var(--text)] tracking-tight">
                    Top Live Pools
                  </h2>
                </div>
                <span className="text-[12px] text-[var(--faint)] tabular-nums">
                  {lastUpdatedMs
                    ? `Updated ${new Date(lastUpdatedMs).toLocaleTimeString()}`
                    : "Updating..."}
                </span>
              </div>

              <TvlVelocityChart
                pools={pools}
                loading={loadingPools}
                maxUtilPct={policy ? Math.round(policy.maxUtilizationBps / 100) : null}
                onStakePool={(id) => void handleStakePool(id)}
                onWithdrawPool={(id) => void handleWithdrawPool(id)}
                onSeeAll={() => setActiveTab("vaults")}
                busyAction={busyAction}
              />
            </section>
          </div>
        )}

        {/* ALL VAULTS TAB — Full Searchable List in Plain English */}
        {activeTab === "vaults" && (
          <div className="space-y-5 anim-tab">
            <div>
              <h1 className="text-[24px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[var(--text)]">
                All Live Savings Vaults ({filteredPools.length} of {pools.length})
              </h1>
              <p className="text-[14px] text-[var(--muted)] mt-1">
                {protocolsList.length > 1
                  ? `Live lending vaults discovered across ${protocolsList.slice(1).join(", ")}.`
                  : "Discovering live lending vaults across connected networks..."}
              </p>
            </div>

            <section className="mono-card rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--rule)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex max-w-full overflow-x-auto rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] p-0.5 text-[13px]">
                    {protocolsList.map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => setProtocolFilter(proto)}
                        className={`px-3.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                          protocolFilter === proto
                            ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                            : "text-[var(--muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {proto === "ALL" ? "All Providers" : proto}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] p-0.5 text-[13px]">
                    {(
                      [
                        { id: "ALL", label: "All" },
                        { id: "SAFE", label: "Safe Only" },
                        { id: "CRITICAL", label: "Risky (Skipped)" },
                      ] as const
                    ).map((hf) => (
                      <button
                        key={hf.id}
                        type="button"
                        onClick={() => setHealthFilter(hf.id)}
                        className={`px-3 py-1 rounded-full whitespace-nowrap transition-colors ${
                          healthFilter === hf.id
                            ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                            : "text-[var(--muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {hf.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--faint)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search asset or vault..."
                    aria-label="Search vaults"
                    className="w-48 h-9 rounded-full border border-[var(--border-strong)] bg-[var(--surface-muted)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--border-highlight)]"
                  />
                </div>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--rule)] text-[12px] text-[var(--faint)]">
                      <th className="py-3 px-5 font-normal">Vault</th>
                      <th className="py-3 px-3 font-normal">Network</th>
                      <th className="py-3 px-3 text-right font-normal">Cash Available</th>
                      <th className="py-3 px-3 text-right font-normal">How Full</th>
                      <th className="py-3 px-3 text-right font-normal">Yearly Return</th>
                      <th className="py-3 px-3 text-right font-normal">In Wallet</th>
                      <th className="py-3 px-3 text-right font-normal">Deposited</th>
                      <th className="py-3 px-3 font-normal">Safety Check</th>
                      <th className="py-3 px-5 text-right font-normal">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rule)]">
                    {filteredPools.map((pool) => {
                      const isBest = bestStakeablePool?.poolId === pool.poolId;
                      return (
                        <tr
                          key={pool.poolId}
                          className={`transition-colors ${
                            pool.userStaked > 0 || isBest
                              ? "bg-[var(--surface-muted)]"
                              : "hover:bg-[var(--surface-muted)]"
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-[var(--text)]">
                                {pool.symbol} Vault
                              </span>
                              {isBest && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-[11px] font-medium">
                                  Top Pick
                                </span>
                              )}
                              {pool.userStaked > 0 && (
                                <span className="px-2 py-0.5 rounded-full border border-[var(--border-highlight)] text-[var(--text)] text-[11px] font-medium">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-[var(--faint)] mt-0.5">{pool.protocol}</div>
                          </td>
                          <td className="py-3.5 px-3 text-[var(--muted)]">{pool.chain}</td>
                          <td className="py-3.5 px-3 text-right tabular-nums text-[var(--text)]">
                            {formatCash(pool.availableLiquidity)} {pool.symbol}
                          </td>
                          <td
                            className={`py-3.5 px-3 text-right tabular-nums ${
                              pool.severity === "CRITICAL" ||
                              (policy != null && pool.utilizationBps > policy.maxUtilizationBps)
                                ? "font-semibold text-[var(--text)] underline decoration-dotted underline-offset-4"
                                : "font-medium text-[var(--muted)]"
                            }`}
                          >
                            {(pool.utilizationBps / 100).toFixed(0)}%
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-[var(--text)]">
                            {(pool.apyBps / 100).toFixed(2)}%
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums">
                            {(pool.walletBalance ?? 0) > 0 ? (
                              <span className="font-medium text-[var(--text)]">
                                {formatWalletBal(pool.walletBalance)} {pool.symbol}
                              </span>
                            ) : (
                              <span className="text-[var(--faint)]">0</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums">
                            {pool.userStaked > 0 ? (
                              <span className="font-semibold text-[var(--text)]">
                                {pool.userStaked.toFixed(4)} {pool.symbol}
                              </span>
                            ) : (pool.autopilotStandby ?? 0) > 0 ? (
                              <span className="font-medium text-[var(--muted)]">
                                {(pool.autopilotStandby ?? 0).toFixed(4)} {pool.symbol} (Standby)
                              </span>
                            ) : (
                              <span className="text-[var(--faint)]">0</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-1.5">
                              {pool.severity === "SAFE" && !pool.blacklisted ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--ok-text)]" />
                              ) : pool.severity === "WARNING" && !pool.blacklisted ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[var(--text)]" />
                              ) : (
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[var(--err-text)]" />
                              )}
                              <span
                                className={`text-[12px] ${
                                  pool.severity === "SAFE" && !pool.blacklisted
                                    ? "text-[var(--ok-text)]"
                                    : pool.severity === "CRITICAL" || pool.blacklisted
                                      ? "text-[var(--err-text)]"
                                      : "text-[var(--muted)]"
                                }`}
                              >
                                {formatSafetyLabel(pool)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            {pool.userStaked > 0 ? (
                              <button
                                type="button"
                                onClick={() => void handleWithdrawPool(pool.poolId)}
                                disabled={busyAction !== null}
                                className="h-8 px-3.5 rounded-full status-err-pill text-[12px] font-medium hover:opacity-85 transition-opacity disabled:opacity-45"
                              >
                                Withdraw
                              </button>
                            ) : pool.stakeSupported && pool.severity !== "CRITICAL" && !pool.blacklisted ? (
                              <button
                                type="button"
                                onClick={() => void handleStakePool(pool.poolId)}
                                disabled={busyAction !== null}
                                className="h-8 px-3.5 rounded-full mono-btn-primary text-[12px] font-medium disabled:opacity-45"
                              >
                                Invest
                              </button>
                            ) : (
                              <span className="text-[12px] text-[var(--faint)]">
                                {pool.severity === "CRITICAL" || pool.blacklisted ? "Skipped" : "View Only"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile 2-line List */}
              <div className="md:hidden divide-y divide-[var(--rule)]">
                {filteredPools.map((pool) => (
                  <div key={pool.poolId} className="px-5 py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-semibold text-[var(--text)]">
                          {pool.symbol} Vault · {pool.protocol}
                        </div>
                        <div className="text-[12px] text-[var(--muted)]">
                          {(pool.utilizationBps / 100).toFixed(0)}% full ·{" "}
                          {formatSafetyLabel(pool)}
                        </div>
                      </div>
                      <span className="text-[15px] font-semibold text-[var(--text)] tabular-nums">
                        {(pool.apyBps / 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12px] tabular-nums">
                      <span className="text-[var(--muted)]">
                        Cash: {formatCash(pool.availableLiquidity)} {pool.symbol}
                        {(pool.walletBalance ?? 0) > 0 && (
                          <span className="text-[var(--text)] font-medium">
                            {" "}· Wallet: {formatWalletBal(pool.walletBalance)}
                          </span>
                        )}
                      </span>
                      {pool.userStaked > 0 ? (
                        <button
                          type="button"
                          onClick={() => void handleWithdrawPool(pool.poolId)}
                          className="h-7 px-3 rounded-full status-err-pill font-medium"
                        >
                          Withdraw
                        </button>
                      ) : pool.stakeSupported && pool.severity !== "CRITICAL" && !pool.blacklisted ? (
                        <button
                          type="button"
                          onClick={() => void handleStakePool(pool.poolId)}
                          className="h-7 px-3 rounded-full mono-btn-primary font-medium"
                        >
                          Invest
                        </button>
                      ) : (
                        <span className="text-[var(--faint)]">
                          {pool.severity === "CRITICAL" || pool.blacklisted ? "Skipped" : "View Only"}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* SAFETY & PROOFS TAB — Plain-English Verification for Judges & Curious Users */}
        {activeTab === "safety" && (
          <div className="space-y-6 anim-tab">
            <div>
              <h1 className="text-[24px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[var(--text)]">
                Safety Controls &amp; Public Proofs
              </h1>
              <p className="text-[14px] text-[var(--muted)] mt-1">
                Every safety rule, wallet permission, and fee receipt is verifiable directly on the
                Ethereum Sepolia and Hedera blockchains.
              </p>
            </div>

            <EnsGuardrailPanel
              ensInput={ensInput}
              onChangeEnsInput={setEnsInput}
              onResolveEns={handleResolveEns}
              ensLoading={ensLoading}
              ensResult={ensResult}
              bloxchainAccount={bloxchainAccount}
              guardrailTrace={guardrailTrace}
              onTestGuardrail={(m) => void handleBloxchainTest(m)}
              monitorEvents={monitorEvents}
              blacklistedPools={blacklistedPools}
              scanCount={scanCount}
              agentOnline={agentOnline}
              capabilities={capabilities}
              policy={policy}
              busyAction={busyAction}
            />

            <HederaLedgerPanel
              ledger={ledger}
              pnlSummary={pnlSummary}
              x402PriceHbar={capabilities?.x402PriceHbar ?? null}
              onRunX402AutoPay={() => void handleX402AutoPay()}
              busyAction={busyAction}
            />
          </div>
        )}

        {/* LIVE DEMO LAB — Full End-to-End Judge Verification Console */}
        {activeTab === "demo" && (
          <DemoLabPanel
            agentUrl={AGENT_URL}
            agentOnline={agentOnline}
            connectedWallet={connectedWallet}
            autopilotVaultAddress={autopilotVaultAddress}
            bloxchainAccount={bloxchainAccount}
            sepoliaAccount={connectedWallet || agentSepoliaAccount}
            hederaAccount={hederaAccount}
            pools={pools}
            scanCount={scanCount}
            policy={policy}
            capabilities={capabilities}
            blacklistedPools={blacklistedPools}
            monitorEvents={monitorEvents}
            pnlSummary={pnlSummary}
            guardrailTrace={guardrailTrace}
            ensInput={ensInput}
            ensResult={ensResult}
            ensLoading={ensLoading}
            busyAction={busyAction}
            onBackToOverview={() => setActiveTab("overview")}
            onRefreshScan={() => syncLivePools(true)}
            onApplyAgentState={applyAgentState}
            onTestGuardrail={handleBloxchainTest}
            onRunX402AutoPay={handleX402AutoPay}
            onResolveEns={() => handleResolveEns()}
            onMintTestTokens={handleMintTestTokens}
            onFetchPnlLedger={fetchPnlLedger}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface)] mt-auto">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--faint)]">
          <span>SentinelYield · Automated Yield &amp; Protection</span>
          <div className="flex flex-wrap items-center gap-4">
            {autopilotVaultAddress && (
              <a
                href={`https://sepolia.etherscan.io/address/${autopilotVaultAddress}`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors"
              >
                Autopilot VaultV2
              </a>
            )}
            {(connectedWallet || agentSepoliaAccount) && (
              <a
                href={`https://sepolia.etherscan.io/address/${connectedWallet || agentSepoliaAccount}`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors"
              >
                {connectedWallet ? "Your Sepolia Wallet" : "Agent Sepolia Signer"}
              </a>
            )}
            {hederaAccount && (
              <a
                href={`https://hashscan.io/testnet/account/${hederaAccount}`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors"
              >
                Hedera Wallet ({hederaAccount})
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

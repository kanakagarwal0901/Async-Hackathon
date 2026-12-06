"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  Fingerprint,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  AgentCapabilities,
  BlacklistedPoolEntry,
  EnsResolution,
  GuardrailTrace,
  MonitorEvent,
  RiskPolicy,
} from "@/types/sentinel";

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_API_URL || "http://localhost:4020";

interface BonzoStatus {
  configured: boolean;
  hederaAccountId: string | null;
  evmAddress: string | null;
  whbarBalance: string;
  aWhbarBalance: string;
  lendingPool: string;
}

interface BonzoActionResponse {
  executed: boolean;
  action: "DEPOSIT" | "WITHDRAW";
  amountHbar: number;
  txHash?: string;
  hashscanUrl?: string;
  aWhbarBalance: string;
  decisionReason: string;
  error?: string;
}

interface EnsGuardrailPanelProps {
  ensInput: string;
  onChangeEnsInput: (val: string) => void;
  onResolveEns: () => void;
  ensLoading: boolean;
  ensResult: EnsResolution | null;
  bloxchainAccount: string | null;
  guardrailTrace: GuardrailTrace | null;
  onTestGuardrail: (mode: "ALLOWED" | "REJECTED") => void;
  monitorEvents: MonitorEvent[];
  blacklistedPools: BlacklistedPoolEntry[];
  scanCount: number;
  agentOnline: boolean;
  capabilities: AgentCapabilities | null;
  policy: RiskPolicy | null;
  busyAction: string | null;
}

function shortAddr(addr: string | null | undefined) {
  if (!addr) return "Not set";
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function fmtTime(tsMs: number) {
  return new Date(tsMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function EnsGuardrailPanel({
  ensInput,
  onChangeEnsInput,
  onResolveEns,
  ensLoading,
  ensResult,
  bloxchainAccount,
  guardrailTrace,
  onTestGuardrail,
  monitorEvents,
  blacklistedPools,
  scanCount,
  agentOnline,
  capabilities,
  policy,
  busyAction,
}: EnsGuardrailPanelProps) {
  const [showWatchdogLog, setShowWatchdogLog] = useState(false);
  const [bonzoStatus, setBonzoStatus] = useState<BonzoStatus | null>(null);
  const [bonzoBusy, setBonzoBusy] = useState(false);
  const [bonzoTrace, setBonzoTrace] = useState<BonzoActionResponse | null>(null);

  const loadBonzoStatus = useCallback(async () => {
    try {
      const res = await fetch(`${AGENT_URL}/api/hedera/defi-status`, { cache: "no-store" });
      if (res.ok) {
        setBonzoStatus((await res.json()) as BonzoStatus);
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadBonzoStatus();
  }, [loadBonzoStatus]);

  async function handleRunHederaDeFi(action?: "DEPOSIT" | "WITHDRAW") {
    setBonzoBusy(true);
    try {
      const res = await fetch(`${AGENT_URL}/api/hedera/defi-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, amountHbar: 0.5 }),
      });
      const data = (await res.json()) as BonzoActionResponse;
      setBonzoTrace(data);
      await loadBonzoStatus();
    } catch (err) {
      setBonzoTrace({
        executed: false,
        action: action ?? "DEPOSIT",
        amountHbar: 0.5,
        aWhbarBalance: bonzoStatus?.aWhbarBalance ?? "0",
        decisionReason: "Network request failed",
        error: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setBonzoBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. AI Watchdog & Protection Rules */}
        <section className="mono-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-[var(--text)]" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">AI Watchdog &amp; Rules</h2>
                <p className="text-[13px] text-[var(--muted)]">
                  Saves 100% of funds on rapid drain, sustained drop, or freeze.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-medium shrink-0 ${
                agentOnline
                  ? "status-ok-pill"
                  : "bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[var(--muted)]"
              }`}
            >
              {agentOnline ? `Active · ${scanCount} scans` : "Offline"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="mono-subcard rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Fast Drain</p>
              <p className="text-[17px] font-semibold text-[var(--text)] mt-1 tabular-nums">
                -{policy?.fastVelocityDropPct ?? 20}%
              </p>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">100% rescue</p>
            </div>
            <div className="mono-subcard rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Max Drop</p>
              <p className="text-[17px] font-semibold text-[var(--text)] mt-1 tabular-nums">
                -{policy?.maxTvlDropPct ?? 50}%
              </p>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                {Math.round((policy?.windowMs ?? 600_000) / 60000)}m window
              </p>
            </div>
            <div className="mono-subcard rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Oracle Guard</p>
              <p className="text-[17px] font-semibold text-[var(--text)] mt-1 tabular-nums">
                {policy?.maxOracleDeviationPct ?? 5}%
              </p>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">Depeg cap</p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-[var(--rule)]">
            <span className="text-[12px] text-[var(--muted)]">
              {blacklistedPools.length} blocked vault{blacklistedPools.length === 1 ? "" : "s"} ·{" "}
              {monitorEvents.length} recorded event{monitorEvents.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={() => setShowWatchdogLog((v) => !v)}
              className="mono-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[12px] font-medium cursor-pointer"
            >
              {showWatchdogLog ? (
                <>
                  Hide Log <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  View Log <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>

          {showWatchdogLog && (
            <div className="space-y-2 max-h-[210px] overflow-y-auto pt-1">
              {blacklistedPools.map((b) => (
                <div
                  key={`${b.poolId}-${b.timestampMs}`}
                  className="status-err-pill rounded-xl px-3.5 py-2 text-[12px] flex items-center justify-between gap-2"
                >
                  <span className="font-semibold truncate">{b.poolId} paused</span>
                  <span className="opacity-85 truncate">{b.reason}</span>
                </div>
              ))}
              {monitorEvents.slice(0, 6).map((evt) => (
                <div
                  key={evt.id}
                  className="bg-[var(--surface-solid)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-[12px] flex items-center justify-between gap-2"
                >
                  <span className="text-[var(--text)] truncate">{evt.message}</span>
                  <span className="text-[var(--faint)] shrink-0 tabular-nums">
                    {fmtTime(evt.timestampMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Smartest DeFi Agent — SaucerSwap Hedera Testnet */}
        <section className="mono-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4 text-[var(--text)]" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Hedera DeFi Execution
                </h2>
                <p className="text-[13px] text-[var(--muted)]">
                  Live HBAR &lt;-&gt; SAUCE swaps on SaucerSwap (Hedera Testnet).
                </p>
              </div>
            </div>
            <span className="status-ok-pill rounded-full px-3 py-1 text-[11px] font-medium shrink-0">
              SAUCE: {Number(bonzoStatus?.aWhbarBalance || 0).toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="mono-subcard rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Hedera Account</p>
              <p className="text-[14px] font-semibold text-[var(--text)] mt-1 tabular-nums">
                {bonzoStatus?.hederaAccountId || "Not set"}
              </p>
            </div>
            <div className="mono-subcard rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">SAUCE Balance</p>
              <p className="text-[14px] font-semibold text-[var(--text)] mt-1 tabular-nums">
                {Number(bonzoStatus?.aWhbarBalance || 0).toFixed(2)} SAUCE
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRunHederaDeFi("DEPOSIT")}
              disabled={bonzoBusy}
              className="mono-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {bonzoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Swap 0.5 HBAR -&gt; SAUCE
            </button>
            <button
              type="button"
              onClick={() => void handleRunHederaDeFi("WITHDRAW")}
              disabled={bonzoBusy || Number(bonzoStatus?.aWhbarBalance || 0) <= 0}
              className="mono-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Unwind SAUCE -&gt; HBAR
            </button>
          </div>

          {bonzoTrace && (
            <div
              className={`rounded-xl p-3.5 text-[12px] ${
                bonzoTrace.executed ? "status-ok-pill" : "status-err-pill"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {bonzoTrace.executed
                    ? `SaucerSwap ${bonzoTrace.action === "DEPOSIT" ? "HBAR -> SAUCE" : "SAUCE -> HBAR"} Confirmed`
                    : "SaucerSwap Swap Failed"}
                </span>
                {bonzoTrace.hashscanUrl && (
                  <a
                    href={bonzoTrace.hashscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    HashScan <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="mt-1 opacity-90">{bonzoTrace.error || bonzoTrace.decisionReason}</p>
            </div>
          )}
        </section>

        {/* 3. Bloxchain Multi-Actor Firewall */}
        <section className="mono-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[var(--text)]" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">Bloxchain Firewall</h2>
                <p className="text-[13px] text-[var(--muted)]">
                  On-chain GuardController approves valid moves and blocks rogue calls.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-medium shrink-0 ${
                capabilities?.bloxchainOnChainReady
                  ? "status-ok-pill"
                  : "bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[var(--muted)]"
              }`}
            >
              {capabilities?.bloxchainOnChainReady ? "Enforced" : "Read-only"}
            </span>
          </div>

          <div className="mono-subcard rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">
                BasicAccount (Sepolia)
              </p>
              <p className="text-[13px] font-mono font-medium text-[var(--text)] mt-0.5">
                {shortAddr(bloxchainAccount)}
              </p>
            </div>
            {bloxchainAccount && (
              <a
                href={`https://sepolia.etherscan.io/address/${bloxchainAccount}`}
                target="_blank"
                rel="noreferrer"
                className="mono-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-medium"
              >
                Etherscan <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onTestGuardrail("ALLOWED")}
              disabled={busyAction !== null}
              className="mono-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busyAction === "blox-ALLOWED" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Test Allowed Move
            </button>
            <button
              type="button"
              onClick={() => onTestGuardrail("REJECTED")}
              disabled={busyAction !== null}
              className="mono-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busyAction === "blox-REJECTED" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Test Blocked Move
            </button>
          </div>

          {guardrailTrace && (
            <div
              className={`rounded-xl p-3.5 text-[12px] ${
                guardrailTrace.kind === "ALLOWED" ? "status-ok-pill" : "status-err-pill"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {guardrailTrace.kind === "ALLOWED" ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  {guardrailTrace.title}
                </span>
                {guardrailTrace.etherscanUrl && (
                  <a
                    href={guardrailTrace.etherscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                  >
                    Receipt <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="mt-1 opacity-90 line-clamp-2">{guardrailTrace.detail}</p>
            </div>
          )}
        </section>

        {/* 4. ENSv2 Identity & Discovery */}
        <section className="mono-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <Fingerprint className="w-4 h-4 text-[var(--text)]" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  ENSv2 Identity &amp; A2A/MCP
                </h2>
                <p className="text-[13px] text-[var(--muted)]">
                  On-chain rules, endpoints, and payment preferences on Sepolia.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-medium shrink-0 ${
                ensResult?.resolvedLive
                  ? "status-ok-pill"
                  : "bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[var(--muted)]"
              }`}
            >
              {ensResult?.resolvedLive ? "Verified" : "Unchecked"}
            </span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={ensInput}
              onChange={(e) => onChangeEnsInput(e.target.value)}
              placeholder="sentinelyield.eth"
              className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3.5 py-2 text-[13px] text-[var(--text)] outline-none focus:border-[var(--text)]"
            />
            <button
              type="button"
              onClick={onResolveEns}
              disabled={ensLoading}
              className="mono-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium shrink-0 cursor-pointer disabled:opacity-45"
            >
              {ensLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Verify"}
            </button>
          </div>

          {ensResult?.records && (
            <div className="mono-subcard rounded-xl p-4 space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Owner</span>
                <span className="font-mono font-medium text-[var(--text)]">
                  {shortAddr(ensResult.resolvedAddress)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">ENSv2 Rule</span>
                <span className="font-semibold text-[var(--text)]">
                  -{ensResult.records.maxTvlDropPct ?? 50}% drop / {ensResult.records.windowSec ?? 600}s
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Pay Assets</span>
                <span className="text-[var(--text)] truncate max-w-[240px]">
                  {ensResult.records.paymentAssets || "HBAR, mUSDC"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--rule)]">
                <span className="text-[var(--faint)]">Agent Card</span>
                <a
                  href={`${AGENT_URL}/.well-known/agent.json`}
                  target="_blank"
                  rel="noreferrer"
                  className="mono-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                >
                  <Bot className="w-3.5 h-3.5" /> A2A / MCP JSON <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

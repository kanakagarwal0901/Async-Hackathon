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

  async function handleRunBonzoDeFi(action?: "DEPOSIT" | "WITHDRAW") {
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
        <section className="card-surface p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-[var(--accent)]" />
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">AI Watchdog &amp; Rules</h2>
                <p className="text-[13px] text-[var(--muted)]">
                  Saves 100% of funds on rapid drain, sustained drop, or freeze.
                </p>
              </div>
            </div>
            <span
              className={`badge-pill shrink-0 ${
                agentOnline ? "badge-safe" : "badge-neutral"
              }`}
            >
              {agentOnline ? `Active · ${scanCount} scans` : "Offline"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-[var(--bg)] p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Fast Drain</p>
              <p className="text-[16px] font-semibold text-[var(--text)] mt-0.5 tabular-nums">
                -{policy?.fastVelocityDropPct ?? 20}%
              </p>
              <p className="text-[11px] text-[var(--muted)]">100% rescue</p>
            </div>
            <div className="rounded-xl bg-[var(--bg)] p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Max Drop</p>
              <p className="text-[16px] font-semibold text-[var(--text)] mt-0.5 tabular-nums">
                -{policy?.maxTvlDropPct ?? 50}%
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                {Math.round((policy?.windowMs ?? 600_000) / 60000)}m window
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg)] p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Oracle Guard</p>
              <p className="text-[16px] font-semibold text-[var(--text)] mt-0.5 tabular-nums">
                {policy?.maxOracleDeviationPct ?? 5}%
              </p>
              <p className="text-[11px] text-[var(--muted)]">Depeg cap</p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[12px] text-[var(--muted)]">
              {blacklistedPools.length} blocked vault{blacklistedPools.length === 1 ? "" : "s"} ·{" "}
              {monitorEvents.length} recorded event{monitorEvents.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={() => setShowWatchdogLog((v) => !v)}
              className="btn-secondary !px-3 !py-1.5 text-[12px]"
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
            <div className="space-y-2 border-t border-[var(--border)] pt-3 max-h-[210px] overflow-y-auto">
              {blacklistedPools.map((b) => (
                <div
                  key={`${b.poolId}-${b.timestampMs}`}
                  className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-[12px] flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-[var(--danger)] truncate">{b.poolId} paused</span>
                  <span className="text-[var(--muted)] truncate">{b.reason}</span>
                </div>
              ))}
              {monitorEvents.slice(0, 6).map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-lg bg-[var(--bg)] px-3 py-2 text-[12px] flex items-center justify-between gap-2"
                >
                  <span className="text-[var(--text)] truncate">{evt.message}</span>
                  <span className="text-[var(--muted)] shrink-0 tabular-nums">
                    {fmtTime(evt.timestampMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Smartest DeFi Agent — Hedera Bonzo Finance */}
        <section className="card-surface p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Coins className="w-5 h-5 text-[var(--accent)]" />
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Hedera DeFi Execution
                </h2>
                <p className="text-[13px] text-[var(--muted)]">
                  Live HBAR &lt;-&gt; SAUCE swaps on SaucerSwap (Hedera Testnet).
                </p>
              </div>
            </div>
            <span className="badge-pill badge-safe shrink-0">
              SAUCE: {Number(bonzoStatus?.aWhbarBalance || 0).toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--bg)] p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Hedera Account</p>
              <p className="text-[14px] font-medium text-[var(--text)] mt-0.5 tabular-nums">
                {bonzoStatus?.hederaAccountId || "Not set"}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg)] p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">SAUCE Balance</p>
              <p className="text-[14px] font-medium text-[var(--text)] mt-0.5 tabular-nums">
                {Number(bonzoStatus?.aWhbarBalance || 0).toFixed(2)} SAUCE
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRunBonzoDeFi("DEPOSIT")}
              disabled={bonzoBusy}
              className="btn-primary text-[13px] !px-4 !py-2"
            >
              {bonzoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Swap 0.5 HBAR -&gt; SAUCE
            </button>
            <button
              type="button"
              onClick={() => void handleRunBonzoDeFi("WITHDRAW")}
              disabled={bonzoBusy || Number(bonzoStatus?.aWhbarBalance || 0) <= 0}
              className="btn-secondary text-[13px] !px-4 !py-2"
            >
              Unwind SAUCE -&gt; HBAR
            </button>
          </div>

          {bonzoTrace && (
            <div
              className={`rounded-xl p-3 text-[12px] ${
                bonzoTrace.executed ? "bg-[var(--safe-soft)]" : "bg-[var(--danger-soft)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">
                  {bonzoTrace.executed
                    ? `SaucerSwap ${bonzoTrace.action === "DEPOSIT" ? "HBAR -> SAUCE" : "SAUCE -> HBAR"} Confirmed`
                    : `SaucerSwap Swap Failed`}
                </span>
                {bonzoTrace.hashscanUrl && (
                  <a
                    href={bonzoTrace.hashscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                  >
                    HashScan <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-[var(--muted)] mt-1">
                {bonzoTrace.error || bonzoTrace.decisionReason}
              </p>
            </div>
          )}
        </section>

        {/* 3. Bloxchain Multi-Actor Firewall */}
        <section className="card-surface p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">Bloxchain Firewall</h2>
                <p className="text-[13px] text-[var(--muted)]">
                  On-chain GuardController approves valid moves and blocks rogue calls.
                </p>
              </div>
            </div>
            <span
              className={`badge-pill shrink-0 ${
                capabilities?.bloxchainOnChainReady ? "badge-safe" : "badge-neutral"
              }`}
            >
              {capabilities?.bloxchainOnChainReady ? "Enforced" : "Read-only"}
            </span>
          </div>

          <div className="rounded-xl bg-[var(--bg)] px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                BasicAccount (Sepolia)
              </p>
              <p className="text-[13px] font-mono text-[var(--text)] mt-0.5">
                {shortAddr(bloxchainAccount)}
              </p>
            </div>
            {bloxchainAccount && (
              <a
                href={`https://sepolia.etherscan.io/address/${bloxchainAccount}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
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
              className="btn-primary text-[13px] !px-4 !py-2"
            >
              {busyAction === "blox-ALLOWED" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Test Allowed Move
            </button>
            <button
              type="button"
              onClick={() => onTestGuardrail("REJECTED")}
              disabled={busyAction !== null}
              className="btn-secondary text-[13px] !px-4 !py-2"
            >
              {busyAction === "blox-REJECTED" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Test Blocked Move
            </button>
          </div>

          {guardrailTrace && (
            <div
              className={`rounded-xl p-3 text-[12px] ${
                guardrailTrace.kind === "ALLOWED" ? "bg-[var(--safe-soft)]" : "bg-[var(--danger-soft)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)]">
                  {guardrailTrace.kind === "ALLOWED" ? (
                    <ShieldCheck className="w-4 h-4 text-[var(--safe)]" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[var(--danger)]" />
                  )}
                  {guardrailTrace.title}
                </span>
                {guardrailTrace.etherscanUrl && (
                  <a
                    href={guardrailTrace.etherscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                  >
                    Receipt <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-[var(--muted)] mt-1 line-clamp-2">{guardrailTrace.detail}</p>
            </div>
          )}
        </section>

        {/* 4. ENSv2 Identity & Discovery */}
        <section className="card-surface p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Fingerprint className="w-5 h-5 text-[var(--accent)]" />
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  ENSv2 Identity &amp; A2A/MCP
                </h2>
                <p className="text-[13px] text-[var(--muted)]">
                  On-chain rules, endpoints, and payment preferences on Sepolia.
                </p>
              </div>
            </div>
            <span className={`badge-pill shrink-0 ${ensResult?.resolvedLive ? "badge-safe" : "badge-neutral"}`}>
              {ensResult?.resolvedLive ? "Verified" : "Unchecked"}
            </span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={ensInput}
              onChange={(e) => onChangeEnsInput(e.target.value)}
              placeholder="sentinelyield.eth"
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[13px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={onResolveEns}
              disabled={ensLoading}
              className="btn-primary text-[13px] !px-4 !py-2 shrink-0"
            >
              {ensLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Verify"}
            </button>
          </div>

          {ensResult?.records && (
            <div className="rounded-xl bg-[var(--bg)] p-3.5 space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)]">Owner</span>
                <span className="font-mono text-[var(--text)]">{shortAddr(ensResult.resolvedAddress)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)]">ENSv2 Rule</span>
                <span className="font-medium text-[var(--text)]">
                  -{ensResult.records.maxTvlDropPct ?? 50}% drop / {ensResult.records.windowSec ?? 600}s
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)]">Pay Assets</span>
                <span className="text-[var(--text)] truncate max-w-[240px]">
                  {ensResult.records.paymentAssets || "HBAR, mUSDC"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)]">Agent Card</span>
                <a
                  href={`${AGENT_URL}/.well-known/agent.json`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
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

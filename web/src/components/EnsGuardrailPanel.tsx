"use client";

import React from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Lock,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  AgentCapabilities,
  BlacklistedPoolEntry,
  EnsResolution,
  GuardrailTrace,
  MonitorEvent,
  RiskPolicy,
} from "@/types/sentinel";

interface EnsGuardrailPanelProps {
  ensInput: string;
  onChangeEnsInput: (val: string) => void;
  onResolveEns: (e: React.FormEvent) => void;
  ensLoading: boolean;
  ensResult: EnsResolution | null;
  bloxchainAccount: string;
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
  const dropRulePct = policy ? String(policy.maxTvlDropPct) : "—";
  const windowMin = policy ? String(Math.round(policy.windowMs / 60_000)) : "—";
  const fastPct = policy ? String(policy.fastVelocityDropPct) : "—";
  const fastWinMin = policy ? String(Math.round(policy.fastVelocityWindowMs / 60_000)) : "—";
  const steadyPct = policy ? String(policy.sustainedDrainDropPct) : "—";
  const maxUtilPct = policy ? (policy.maxUtilizationBps / 100).toFixed(0) : "—";
  const cashDropPct = policy ? String(policy.cashCrunchDropPct) : "—";
  const oraclePct = policy ? String(policy.maxOracleDeviationPct) : "—";

  return (
    <div className="space-y-5">
      {/* Live 5-Tier Protection Policy Strip */}
      <section className="mono-card rounded-2xl p-5 sm:p-6 anim-rise">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text)] tracking-tight">
              Active 5-Tier Safety Rules
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5">
              Synced live from the watchdog agent and ENSv2 policy records.
            </p>
          </div>
          {capabilities && (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium border ${
                  capabilities.monitorActive
                    ? "status-ok-pill"
                    : "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border-subtle)]"
                }`}
              >
                {capabilities.monitorActive ? "Watchdog Running" : "Watchdog Standby"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium border ${
                  capabilities.bloxchainOnChainReady
                    ? "status-ok-pill"
                    : "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border-subtle)]"
                }`}
              >
                {capabilities.bloxchainOnChainReady ? "Safety Lock Ready" : "Read-Only Lock"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium border ${
                  capabilities.hederaX402Ready
                    ? "status-ok-pill"
                    : "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border-subtle)]"
                }`}
              >
                {capabilities.hederaX402Ready ? "Hedera Payments Ready" : "Payments Standby"}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[13px] tabular-nums">
          <div className="p-3.5 rounded-xl mono-subcard">
            <div className="text-[12px] text-[var(--faint)]">Tier 1: Fast Drop</div>
            <div className="font-semibold text-[var(--text)] mt-0.5">
              &ge;{fastPct}% in {fastWinMin}m
            </div>
            <div className="text-[12px] text-[var(--muted)]">Pulls 50%–100% out</div>
          </div>
          <div className="p-3.5 rounded-xl mono-subcard">
            <div className="text-[12px] text-[var(--faint)]">Tier 2: Steady Drain</div>
            <div className="font-semibold text-[var(--text)] mt-0.5">
              &ge;{steadyPct}% in {windowMin}m
            </div>
            <div className="text-[12px] text-[var(--muted)]">100% exit + block</div>
          </div>
          <div className="p-3.5 rounded-xl mono-subcard">
            <div className="text-[12px] text-[var(--faint)]">Tier 3: Crash Rule</div>
            <div className="font-semibold text-[var(--text)] mt-0.5">
              &ge;{dropRulePct}% in {windowMin}m
            </div>
            <div className="text-[12px] text-[var(--muted)]">100% exit + Hedera alert</div>
          </div>
          <div className="p-3.5 rounded-xl mono-subcard">
            <div className="text-[12px] text-[var(--faint)]">Guard 4: Cash Crunch</div>
            <div className="font-semibold text-[var(--text)] mt-0.5">&gt;{maxUtilPct}% full</div>
            <div className="text-[12px] text-[var(--muted)]">
              Or &gt;{cashDropPct}% cash drop
            </div>
          </div>
          <div className="p-3.5 rounded-xl mono-subcard col-span-2 sm:col-span-1">
            <div className="text-[12px] text-[var(--faint)]">Guard 5: Price Check</div>
            <div className="font-semibold text-[var(--text)] mt-0.5">
              &gt;{oraclePct}% mismatch
            </div>
            <div className="text-[12px] text-[var(--muted)]">Chainlink vs. vault price</div>
          </div>
        </div>

        {blacklistedPools.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[var(--rule)] text-[13px] text-[var(--err-text)]">
            <strong>Blocked Vaults ({blacklistedPools.length}):</strong>{" "}
            <span className="text-[var(--muted)]">
              {blacklistedPools.map((b) => `${b.poolId} (${b.reason})`).join(" · ")}
            </span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 24/7 Watchdog Log (Monitor Heartbeat) */}
        <section className="lg:col-span-4 mono-card mono-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 anim-rise anim-d1">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Radio className="w-4 h-4 text-[var(--text)] mt-1 shrink-0 icon-lift" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[var(--text)] tracking-tight">
                    24/7 Watchdog Activity
                  </h2>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5">
                    Live log of every background safety check and automatic rescue.
                  </p>
                </div>
              </div>
              <span className="text-[12px] text-[var(--faint)] tabular-nums shrink-0">
                Checks: {scanCount}
              </span>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1 text-[13px]">
              {monitorEvents.length === 0 ? (
                <div className="p-4 rounded-xl mono-subcard space-y-3 text-[var(--muted)]">
                  <p>
                    {agentOnline
                      ? "Waiting for the next background check..."
                      : "The live background agent on port 4020 is offline right now, so live rates are being read directly from the blockchains."}
                  </p>
                </div>
              ) : (
                monitorEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      ev.type === "AUTO_EMERGENCY_EXIT" || ev.type === "ANOMALY_ALERT"
                        ? "border-[var(--err-border)] bg-[var(--err-bg)]"
                        : ev.type === "STAKE" || ev.type === "WITHDRAW"
                          ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-muted)]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[12px] text-[var(--muted)] tabular-nums">
                      <span className="font-semibold text-[var(--text)]">{ev.type}</span>
                      <span>{new Date(ev.timestampMs).toLocaleTimeString()}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--text)]">{ev.message}</p>
                    {(ev.etherscanUrl || ev.hcsHashscanUrl) && (
                      <div className="mt-1.5 flex flex-wrap gap-3 text-[12px]">
                        {ev.etherscanUrl && (
                          <a
                            href={ev.etherscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[var(--text)] underline underline-offset-2"
                          >
                            Sepolia Receipt <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                        {ev.hcsHashscanUrl && (
                          <a
                            href={ev.hcsHashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[var(--text)] underline underline-offset-2"
                          >
                            Hedera Proof #{ev.hcsSequenceNumber} <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--rule)] text-[12px] text-[var(--faint)]">
            {agentOnline ? "Connected to 24/7 watchdog" : "Direct live rate reader active"}
          </div>
        </section>

        {/* Safety Lock (Bloxchain Permissions) */}
        <section className="lg:col-span-4 mono-card mono-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 anim-rise anim-d2">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Lock className="w-4 h-4 text-[var(--text)] mt-1 shrink-0 icon-lift" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[var(--text)] tracking-tight">
                    Safety Lock (Permissions)
                  </h2>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5">
                    Powered by ParticleCS Bloxchain. Our guardian can only use approved vaults—it
                    can never send money to strangers.
                  </p>
                </div>
              </div>
              {bloxchainAccount && (
                <a
                  href={`https://sepolia.etherscan.io/address/${bloxchainAccount}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[12px] text-[var(--text)] underline underline-offset-2 shrink-0"
                >
                  Vault Lock <ArrowUpRight className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onTestGuardrail("ALLOWED")}
                disabled={busyAction !== null}
                className="h-9 px-3 rounded-full status-ok-pill text-[12px] font-medium whitespace-nowrap inline-flex items-center justify-center gap-1.5 hover:opacity-85 transition-opacity disabled:opacity-45"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {busyAction === "blox-ALLOWED" ? "Testing..." : "Test Safe Action"}
              </button>
              <button
                type="button"
                onClick={() => onTestGuardrail("REJECTED")}
                disabled={busyAction !== null}
                className="h-9 px-3 rounded-full status-err-pill text-[12px] font-medium whitespace-nowrap inline-flex items-center justify-center gap-1.5 hover:opacity-85 transition-opacity disabled:opacity-45"
              >
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                {busyAction === "blox-REJECTED" ? "Testing..." : "Test Block Rule"}
              </button>
            </div>

            {guardrailTrace ? (
              <div
                className={`p-3.5 rounded-xl border text-[13px] space-y-1.5 anim-tab ${
                  guardrailTrace.kind === "ALLOWED"
                    ? "bg-[var(--ok-bg)] border-[var(--ok-border)] text-[var(--text)]"
                    : "bg-[var(--err-bg)] border-[var(--err-border)] text-[var(--text)]"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 font-semibold ${
                    guardrailTrace.kind === "ALLOWED" ? "text-[var(--ok-text)]" : "text-[var(--err-text)]"
                  }`}
                >
                  {guardrailTrace.kind === "ALLOWED" ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                  )}
                  <span>{guardrailTrace.title}</span>
                </div>
                <p className="text-[12px] break-all opacity-90">{guardrailTrace.detail}</p>
                {guardrailTrace.etherscanUrl && (
                  <a
                    href={guardrailTrace.etherscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] underline font-medium"
                  >
                    View Receipt on Etherscan <ArrowUpRight className="w-3 h-3" />
                  </a>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl mono-subcard text-[13px] text-[var(--muted)]">
                Click either button above to test our safety lock live on Ethereum Sepolia.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[var(--rule)] text-[12px] text-[var(--faint)]">
            Enforced directly on the blockchain
          </div>
        </section>

        {/* Public Agent Profile (ENSv2) */}
        <section className="lg:col-span-4 mono-card mono-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 anim-rise anim-d3">
          <div className="space-y-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--text)] tracking-tight">
                Verify Guardian Profile
              </h2>
              <p className="text-[13px] text-[var(--muted)] mt-0.5">
                Look up any public <code className="font-mono text-[12px]">.eth</code> name (ENSv2)
                to load its real wallet address and rescue rules.
              </p>
            </div>

            <form onSubmit={onResolveEns} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--faint)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ensInput}
                  onChange={(e) => onChangeEnsInput(e.target.value)}
                  placeholder="sentinelyield.eth"
                  aria-label="Enter agent name to verify"
                  className="w-full h-9 pl-8 pr-3 text-[13px] bg-[var(--surface-muted)] border border-[var(--border-subtle)] rounded-full text-[var(--text)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--border-highlight)]"
                />
              </div>
              <button
                type="submit"
                disabled={ensLoading || !ensInput.trim()}
                className="h-9 px-4 rounded-full mono-btn-primary text-[13px] font-medium disabled:opacity-45 shrink-0"
              >
                {ensLoading ? "..." : "Look Up"}
              </button>
            </form>

            <div className="p-3.5 rounded-xl mono-subcard space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Public Name</span>
                <span className="font-medium text-[var(--text)] truncate">
                  {ensResult ? ensResult.ensName : ensInput || "Enter .eth name"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Verified Wallet</span>
                <code className="font-mono text-[12px] text-[var(--text)] truncate max-w-[170px]">
                  {ensResult?.resolvedAddress ?? "Click Look Up to check"}
                </code>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Rescue Trigger</span>
                <span className="font-medium text-[var(--text)] tabular-nums">
                  {ensResult?.records?.maxTvlDropPct != null
                    ? `${ensResult.records.maxTvlDropPct}% drop`
                    : `${dropRulePct}% drop`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--faint)]">Time Window</span>
                <span className="font-medium text-[var(--text)] tabular-nums">
                  {ensResult?.records?.windowSec != null
                    ? `${Math.round(ensResult.records.windowSec / 60)} mins`
                    : `${windowMin} mins`}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--rule)] text-[12px] text-[var(--faint)]">
            Live lookup on Ethereum Sepolia (ENSv2)
          </div>
        </section>
      </div>
    </div>
  );
}

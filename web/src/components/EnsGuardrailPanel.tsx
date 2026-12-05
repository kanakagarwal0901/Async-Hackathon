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
      <section className="bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
              Active 5-Tier Safety Rules
            </h2>
            <p className="text-[13px] text-[#5c5c62] mt-0.5">
              Synced live from the watchdog agent and ENSv2 policy records.
            </p>
          </div>
          {capabilities && (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium ${
                  capabilities.monitorActive
                    ? "bg-[#eaf7ef] text-[#1e7e48]"
                    : "bg-[#f5f5f7] text-[#5c5c62]"
                }`}
              >
                {capabilities.monitorActive ? "Watchdog Running" : "Watchdog Standby"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium ${
                  capabilities.bloxchainOnChainReady
                    ? "bg-[#eaf7ef] text-[#1e7e48]"
                    : "bg-[#f5f5f7] text-[#5c5c62]"
                }`}
              >
                {capabilities.bloxchainOnChainReady ? "Safety Lock Ready" : "Read-Only Lock"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-medium ${
                  capabilities.hederaX402Ready
                    ? "bg-[#eaf7ef] text-[#1e7e48]"
                    : "bg-[#f5f5f7] text-[#5c5c62]"
                }`}
              >
                {capabilities.hederaX402Ready ? "Hedera Payments Ready" : "Payments Standby"}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[13px] tabular-nums">
          <div className="p-3 rounded-lg bg-[#f5f5f7]">
            <div className="text-[12px] text-[#6e6e73]">Tier 1: Fast Drop</div>
            <div className="font-semibold text-[#1d1d1f] mt-0.5">
              &ge;{fastPct}% in {fastWinMin}m
            </div>
            <div className="text-[12px] text-[#5c5c62]">Pulls 50%–100% out</div>
          </div>
          <div className="p-3 rounded-lg bg-[#f5f5f7]">
            <div className="text-[12px] text-[#6e6e73]">Tier 2: Steady Drain</div>
            <div className="font-semibold text-[#1d1d1f] mt-0.5">
              &ge;{steadyPct}% in {windowMin}m
            </div>
            <div className="text-[12px] text-[#5c5c62]">100% exit + block</div>
          </div>
          <div className="p-3 rounded-lg bg-[#f5f5f7]">
            <div className="text-[12px] text-[#6e6e73]">Tier 3: Crash Rule</div>
            <div className="font-semibold text-[#1d1d1f] mt-0.5">
              &ge;{dropRulePct}% in {windowMin}m
            </div>
            <div className="text-[12px] text-[#5c5c62]">100% exit + Hedera alert</div>
          </div>
          <div className="p-3 rounded-lg bg-[#f5f5f7]">
            <div className="text-[12px] text-[#6e6e73]">Guard 4: Cash Crunch</div>
            <div className="font-semibold text-[#1d1d1f] mt-0.5">&gt;{maxUtilPct}% full</div>
            <div className="text-[12px] text-[#5c5c62]">
              Or &gt;{cashDropPct}% cash drop
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#f5f5f7] col-span-2 sm:col-span-1">
            <div className="text-[12px] text-[#6e6e73]">Guard 5: Price Check</div>
            <div className="font-semibold text-[#1d1d1f] mt-0.5">
              &gt;{oraclePct}% mismatch
            </div>
            <div className="text-[12px] text-[#5c5c62]">Chainlink vs. vault price</div>
          </div>
        </div>

        {blacklistedPools.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#efeff4] text-[13px] text-[#881337]">
            <strong>Blocked Vaults ({blacklistedPools.length}):</strong>{" "}
            {blacklistedPools.map((b) => `${b.poolId} (${b.reason})`).join(" · ")}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 24/7 Watchdog Log (Monitor Heartbeat) */}
        <section className="lg:col-span-4 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Radio className="w-4 h-4 text-[#1e7e48] mt-1 shrink-0" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                    24/7 Watchdog Activity
                  </h2>
                  <p className="text-[13px] text-[#5c5c62] mt-0.5">
                    Live log of every background safety check and automatic rescue.
                  </p>
                </div>
              </div>
              <span className="text-[12px] text-[#6e6e73] tabular-nums shrink-0">
                Checks: {scanCount}
              </span>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1 text-[13px]">
              {monitorEvents.length === 0 ? (
                <div className="p-4 rounded-lg bg-[#f5f5f7] border border-[#efeff4] space-y-3 text-[#5c5c62]">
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
                    className={`rounded-lg border p-3 ${
                      ev.type === "AUTO_EMERGENCY_EXIT" || ev.type === "ANOMALY_ALERT"
                        ? "border-[#fecdd3] bg-[#fff0f2]"
                        : ev.type === "STAKE" || ev.type === "WITHDRAW"
                          ? "border-[#b7e4c7] bg-[#eaf7ef]"
                          : "border-[#efeff4] bg-[#f5f5f7]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[12px] text-[#5c5c62] tabular-nums">
                      <span className="font-semibold text-[#1d1d1f]">{ev.type}</span>
                      <span>{new Date(ev.timestampMs).toLocaleTimeString()}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-[#1d1d1f]">{ev.message}</p>
                    {(ev.etherscanUrl || ev.hcsHashscanUrl) && (
                      <div className="mt-1.5 flex flex-wrap gap-3 text-[12px]">
                        {ev.etherscanUrl && (
                          <a
                            href={ev.etherscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#0066cc] hover:underline"
                          >
                            Sepolia Receipt <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                        {ev.hcsHashscanUrl && (
                          <a
                            href={ev.hcsHashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#1d1d1f] hover:underline"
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

          <div className="pt-2 border-t border-[#efeff4] text-[12px] text-[#6e6e73]">
            {agentOnline ? "Connected to 24/7 watchdog" : "Direct live rate reader active"}
          </div>
        </section>

        {/* Safety Lock (Bloxchain Permissions) */}
        <section className="lg:col-span-4 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#1d1d1f] mt-1 shrink-0" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                    Safety Lock (Permissions)
                  </h2>
                  <p className="text-[13px] text-[#5c5c62] mt-0.5">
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
                  className="inline-flex items-center gap-0.5 text-[12px] text-[#0066cc] hover:underline shrink-0"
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
                className="h-9 px-3 rounded-full border border-[#1e7e48] text-[#1e7e48] bg-[#ffffff] hover:bg-[#eaf7ef] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {busyAction === "blox-ALLOWED" ? "Testing..." : "Test Safe Action"}
              </button>
              <button
                type="button"
                onClick={() => onTestGuardrail("REJECTED")}
                disabled={busyAction !== null}
                className="h-9 px-3 rounded-full border border-[#c41e3a] text-[#c41e3a] bg-[#ffffff] hover:bg-[#fff0f2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <XCircle className="w-4 h-4" />
                {busyAction === "blox-REJECTED" ? "Testing..." : "Test Blocked Transfer"}
              </button>
            </div>

            {guardrailTrace ? (
              <div
                className={`p-3.5 rounded-lg border text-[13px] space-y-1.5 ${
                  guardrailTrace.kind === "ALLOWED"
                    ? "bg-[#eaf7ef] border-[#b7e4c7] text-[#14532d]"
                    : "bg-[#fff0f2] border-[#fecdd3] text-[#881337]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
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
              <div className="p-3.5 rounded-lg bg-[#f5f5f7] border border-[#efeff4] text-[13px] text-[#5c5c62]">
                Click either button above to test our safety lock live on Ethereum Sepolia.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#efeff4] text-[12px] text-[#6e6e73]">
            Enforced directly on the blockchain
          </div>
        </section>

        {/* Public Agent Profile (ENSv2) */}
        <section className="lg:col-span-4 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                Verify Guardian Profile
              </h2>
              <p className="text-[13px] text-[#5c5c62] mt-0.5">
                Look up any public <code className="font-mono text-[12px]">.eth</code> name (ENSv2)
                to load its real wallet address and rescue rules.
              </p>
            </div>

            <form onSubmit={onResolveEns} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#6e6e73] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ensInput}
                  onChange={(e) => onChangeEnsInput(e.target.value)}
                  placeholder="your-agent.eth"
                  aria-label="Enter agent name to verify"
                  className="w-full h-9 pl-8 pr-3 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] placeholder:text-[#6e6e73] focus:outline-none focus:bg-[#ffffff] focus:border-[#0071e3]"
                />
              </div>
              <button
                type="submit"
                disabled={ensLoading || !ensInput.trim()}
                className="h-9 px-4 rounded-full bg-[#0071e3] text-[#ffffff] text-[13px] font-medium hover:bg-[#0077ed] transition-colors disabled:opacity-50 shrink-0"
              >
                {ensLoading ? "..." : "Look Up"}
              </button>
            </form>

            <div className="p-3.5 rounded-lg bg-[#f5f5f7] space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6e6e73]">Public Name</span>
                <span className="font-medium text-[#1d1d1f] truncate">
                  {ensResult ? ensResult.ensName : ensInput || "Enter .eth name"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6e6e73]">Verified Wallet</span>
                <code className="font-mono text-[12px] text-[#1d1d1f] truncate max-w-[170px]">
                  {ensResult?.resolvedAddress ?? "Click Look Up to check"}
                </code>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6e6e73]">Rescue Trigger</span>
                <span className="font-medium text-[#1d1d1f] tabular-nums">
                  {ensResult?.records?.maxTvlDropPct !== null &&
                  ensResult?.records?.maxTvlDropPct !== undefined
                    ? `${ensResult.records.maxTvlDropPct}% drop`
                    : `${dropRulePct}% drop`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6e6e73]">Time Window</span>
                <span className="font-medium text-[#1d1d1f] tabular-nums">
                  {ensResult?.records?.windowSec !== null &&
                  ensResult?.records?.windowSec !== undefined
                    ? `${Math.round(ensResult.records.windowSec / 60)} mins`
                    : `${windowMin} mins`}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#efeff4] text-[12px] text-[#6e6e73]">
            Live lookup on Ethereum Sepolia (ENSv2)
          </div>
        </section>
      </div>
    </div>
  );
}

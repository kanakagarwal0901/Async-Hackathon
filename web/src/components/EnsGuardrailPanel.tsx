"use client";

import React from "react";
import { ArrowUpRight, CheckCircle2, Lock, Search, XCircle } from "lucide-react";
import type { EnsResolution, GuardrailTrace } from "@/types/sentinel";

interface EnsGuardrailPanelProps {
  ensInput: string;
  onChangeEnsInput: (val: string) => void;
  onResolveEns: (e: React.FormEvent) => void;
  ensLoading: boolean;
  ensResult: EnsResolution | null;
  bloxchainAccount: string;
  guardrailTrace: GuardrailTrace | null;
  onTestGuardrail: (mode: "ALLOWED" | "REJECTED") => void;
  busyAction: string | null;
  compact?: boolean;
}

const GUARDED_RULES = [
  {
    action: "deposit(uint256)",
    selector: "0xb6b55f25",
    target: "Pool A & Pool B (Whitelisted)",
    verdict: "ALLOW" as const,
  },
  {
    action: "withdraw(uint256)",
    selector: "0x2e1a7d4d",
    target: "Pool A & Pool B (Whitelisted)",
    verdict: "ALLOW" as const,
  },
  {
    action: "emergencyWithdraw()",
    selector: "0xdb2e21bc",
    target: "Pool A & Pool B (Circuit Breaker)",
    verdict: "ALLOW" as const,
  },
  {
    action: "transfer(address,uint256)",
    selector: "0xa9059cbb",
    target: "Arbitrary / External EOA",
    verdict: "REJECT" as const,
  },
];

export function EnsGuardrailPanel({
  ensInput,
  onChangeEnsInput,
  onResolveEns,
  ensLoading,
  ensResult,
  bloxchainAccount,
  guardrailTrace,
  onTestGuardrail,
  busyAction,
  compact = false,
}: EnsGuardrailPanelProps) {
  return (
    <div className={compact ? "space-y-4" : "grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"}>
      {/* ENSv2 Live Sepolia Identity & Policy Lookup */}
      <section
        className={`${
          compact ? "" : "lg:col-span-6"
        } bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4`}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                ENSv2 Agent Identity &amp; Policy
              </h2>
              <p className="text-[13px] text-[#5c5c62] mt-0.5">
                Live Sepolia resolution via UniversalResolverV2 with zero hard-coded addresses.
              </p>
            </div>
            <code className="font-mono text-[11px] text-[#5c5c62] bg-[#f5f5f7] px-2.5 py-1 rounded-full">
              0xeEeE...EeEe
            </code>
          </div>

          <form
            onSubmit={onResolveEns}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6e6e73] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ensInput}
                onChange={(e) => onChangeEnsInput(e.target.value)}
                placeholder="Enter Sepolia .eth name (e.g. vitalik.eth)"
                aria-label="Sepolia ENSv2 agent name"
                className="w-full h-10 pl-10 pr-3 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] placeholder:text-[#6e6e73] focus:outline-none focus:bg-[#ffffff] focus:border-[#0071e3]"
              />
            </div>
            <button
              type="submit"
              disabled={ensLoading || !ensInput.trim()}
              className="h-10 px-5 rounded-full bg-[#0071e3] text-[#ffffff] text-[13px] font-medium hover:bg-[#0077ed] transition-colors disabled:opacity-50 shrink-0"
            >
              {ensLoading ? "Resolving..." : "Resolve ENSv2"}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
            <div className="p-3 rounded-lg bg-[#f5f5f7]">
              <div className="text-[12px] text-[#6e6e73]">Resolved Name</div>
              <div className="font-medium text-[#1d1d1f] mt-0.5 truncate">
                {ensResult ? ensResult.ensName : "Awaiting query"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#f5f5f7]">
              <div className="text-[12px] text-[#6e6e73]">Resolution Status</div>
              <div
                className={`font-medium mt-0.5 ${
                  ensResult
                    ? ensResult.resolvedLive
                      ? "text-[#1e7e48]"
                      : "text-[#92400e]"
                    : "text-[#5c5c62]"
                }`}
              >
                {ensResult
                  ? ensResult.resolvedLive
                    ? "Live Sepolia Record"
                    : ensResult.error || "No address bound"
                  : "Ready on Sepolia"}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#f5f5f7] space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6e6e73]">Bound Address</span>
              <code className="font-mono text-[12px] text-[#1d1d1f] truncate max-w-[220px]">
                {ensResult?.resolvedAddress ?? "—"}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6e6e73]">ENSIP-26 Max TVL Drop</span>
              <span className="font-medium text-[#1d1d1f] tabular-nums">
                {ensResult?.records?.maxTvlDropPct !== null &&
                ensResult?.records?.maxTvlDropPct !== undefined
                  ? `${ensResult.records.maxTvlDropPct}%`
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6e6e73]">ENSIP-26 Window</span>
              <span className="font-medium text-[#1d1d1f] tabular-nums">
                {ensResult?.records?.windowSec !== null &&
                ensResult?.records?.windowSec !== undefined
                  ? `${ensResult.records.windowSec}s`
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6e6e73]">Bloxchain Account</span>
              <code className="font-mono text-[12px] text-[#1d1d1f] truncate max-w-[220px]">
                {ensResult?.records?.bloxchainAccount ?? bloxchainAccount}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6e6e73]">Hedera Account</span>
              <code className="font-mono text-[12px] text-[#1d1d1f]">
                {ensResult?.records?.hederaAccount ?? "0.0.11073932"}
              </code>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[#efeff4] text-[13px] text-[#6e6e73]">
          Reads live text records directly from Sepolia ENSv2 without hard-coded addresses.
        </div>
      </section>

      {/* ParticleCS Bloxchain On-Chain Guardrails */}
      <section
        className={`${
          compact ? "" : "lg:col-span-6"
        } bg-[#ffffff] border border-[#e5e5ea] rounded-2xl p-5 flex flex-col justify-between gap-4`}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-[#1d1d1f] mt-1 shrink-0" />
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                  ParticleCS Bloxchain Guardrails
                </h2>
                <p className="text-[13px] text-[#5c5c62] mt-0.5">
                  RuntimeRBAC and GuardController enforce allowed selectors directly on Sepolia.
                </p>
              </div>
            </div>
            <a
              href={`https://sepolia.etherscan.io/address/${bloxchainAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[12px] text-[#0066cc] hover:underline font-mono"
            >
              {bloxchainAccount.slice(0, 6)}...{bloxchainAccount.slice(-4)}
              <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>

          {/* Desktop Permission Table */}
          <div className="hidden md:block">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#e5e5ea] text-[13px] text-[#6e6e73] font-normal">
                  <th className="py-2 pr-3 font-normal">Function</th>
                  <th className="py-2 px-2 font-normal">Selector</th>
                  <th className="py-2 px-2 font-normal">Scope</th>
                  <th className="py-2 pl-2 text-right font-normal">Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeff4]">
                {GUARDED_RULES.map((rule) => (
                  <tr key={rule.selector}>
                    <td className="py-2.5 pr-3 font-medium text-[#1d1d1f]">{rule.action}</td>
                    <td className="py-2.5 px-2 text-[13px] text-[#5c5c62]">
                      <code className="font-mono text-[12px]">{rule.selector}</code>
                    </td>
                    <td className="py-2.5 px-2 text-[#5c5c62]">{rule.target}</td>
                    <td className="py-2.5 pl-2 text-right">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
                          rule.verdict === "ALLOW"
                            ? "bg-[#eaf7ef] text-[#1e7e48]"
                            : "bg-[#fff0f2] text-[#c41e3a]"
                        }`}
                      >
                        {rule.verdict}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile 2-line Permission List */}
          <div className="md:hidden divide-y divide-[#efeff4]">
            {GUARDED_RULES.map((rule) => (
              <div key={rule.selector} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                    {rule.action}
                  </div>
                  <div className="text-[13px] text-[#5c5c62] truncate">
                    <code className="font-mono text-[12px]">{rule.selector}</code> · {rule.target}
                  </div>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
                    rule.verdict === "ALLOW"
                      ? "bg-[#eaf7ef] text-[#1e7e48]"
                      : "bg-[#fff0f2] text-[#c41e3a]"
                  }`}
                >
                  {rule.verdict}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {/* Interactive Allowed vs Rejected Demonstration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onTestGuardrail("ALLOWED")}
              disabled={busyAction !== null}
              className="h-10 px-4 rounded-full border border-[#1e7e48] text-[#1e7e48] bg-[#ffffff] hover:bg-[#eaf7ef] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              Test Allowed Pool Tx
            </button>
            <button
              type="button"
              onClick={() => onTestGuardrail("REJECTED")}
              disabled={busyAction !== null}
              className="h-10 px-4 rounded-full border border-[#c41e3a] text-[#c41e3a] bg-[#ffffff] hover:bg-[#fff0f2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              Test Rejected Rogue Tx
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
              <div className="font-semibold">{guardrailTrace.title}</div>
              <p className="text-[13px] opacity-90">{guardrailTrace.detail}</p>
              <div className="pt-1 flex flex-wrap items-center gap-4 text-[12px] opacity-90">
                {guardrailTrace.selector && (
                  <span>
                    Selector: <code className="font-mono">{guardrailTrace.selector}</code>
                  </span>
                )}
                {guardrailTrace.etherscanUrl && (
                  <a
                    href={guardrailTrace.etherscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline font-medium"
                  >
                    View on Sepolia Etherscan
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-[#f5f5f7] border border-[#efeff4] text-[13px] text-[#5c5c62] space-y-1">
              <div className="font-medium text-[#1d1d1f]">On-chain verification trace</div>
              <p>
                Run an allowed pool action or rogue transfer check above to inspect the
                GuardController calldata verdict.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

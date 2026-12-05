"use client";

import React, { useState } from "react";
import { ArrowRight, CheckCircle2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";

interface AppleProductTourProps {
  capitalUsdc: number;
  onOpenConsole: () => void;
  onSimulateFromTour: () => void;
}

type DefenseStage = "detect" | "verify" | "rescue";

const STAGES: Record<
  DefenseStage,
  {
    label: string;
    headline: string;
    body: string;
    metricLabel: string;
    metricValue: string;
  }
> = {
  detect: {
    label: "Detect",
    headline: "10-minute sliding-window telemetry catches drains before pools empty.",
    body: "Every block and telemetry tick compares current available liquidity against the rolling 10-minute peak. When TVL falls 50% or utilization crosses 95%, SentinelYield flags CRITICAL immediately.",
    metricLabel: "Tripwire Threshold",
    metricValue: "50% drop / 600s",
  },
  verify: {
    label: "Verify",
    headline: "ParticleCS Bloxchain blocks rogue transfers at the smart contract layer.",
    body: "Even if the off-chain agent key is compromised, RuntimeRBAC and GuardController restrict execution to deposit(), withdraw(), and emergencyWithdraw() on whitelisted pools only.",
    metricLabel: "Allowed Selectors",
    metricValue: "3 whitelisted",
  },
  rescue: {
    label: "Rescue",
    headline: "One-click emergencyWithdraw() exits bad pools and logs proof on Hedera.",
    body: "Available liquidity is pulled immediately from the distressed pool, reweighted into healthy reserves like Pool A, and logged immutably to Hedera Consensus Service.",
    metricLabel: "Post-Exit Weight",
    metricValue: "100% Safe Pool A",
  },
};

const SPEC_ROWS = [
  {
    layer: "Identity & Policy",
    partner: "ENSv2 (Sepolia)",
    mechanism: "UniversalResolverV2 (0xeEeE...EeEe) + ENSIP-26 risk records",
    guarantee: "Zero hard-coded agent addresses or risk parameters",
  },
  {
    layer: "Execution Guardrails",
    partner: "ParticleCS Bloxchain",
    mechanism: "BasicAccount + RuntimeRBAC + GuardController whitelist",
    guarantee: "On-chain revert on unauthorized transfer() or rogue target",
  },
  {
    layer: "Pool Rescue",
    partner: "GuardedYieldPool (Sepolia)",
    mechanism: "Share-based vault with non-reverting partial emergencyWithdraw()",
    guarantee: "Rescues remaining cash during multi-minute drains & bank runs",
  },
  {
    layer: "Economics & Audit",
    partner: "Hedera Testnet (x402 + HCS)",
    mechanism: "ExactHederaScheme settlement + Bonzo DataProvider + HCS topic",
    guarantee: "Verifiable positive agent P&L and immutable rescue trail",
  },
];

export function AppleProductTour({
  capitalUsdc,
  onOpenConsole,
  onSimulateFromTour,
}: AppleProductTourProps) {
  const [stage, setStage] = useState<DefenseStage>("detect");
  const [drainSimPct, setDrainSimPct] = useState<number>(60);

  const rescuedAmount = Math.round(capitalUsdc * (1 - drainSimPct / 100));
  const currentStage = STAGES[stage];

  return (
    <div className="space-y-0">
      {/* Chapter 1: Crisp White Apple Product Hero */}
      <section className="bg-[#ffffff] border-b border-[#e5e5ea] px-4 sm:px-6 py-16 sm:py-24">
        <div className="max-w-[980px] mx-auto text-center space-y-6">
          <h1 className="text-[36px] sm:text-[56px] font-semibold tracking-[-0.03em] leading-[1.05] text-[#1d1d1f]">
            Yield that protects itself.
          </h1>
          <p className="max-w-[640px] mx-auto text-[18px] sm:text-[21px] leading-[1.4] text-[#5c5c62] font-normal">
            Deposit once. SentinelYield allocates across lending pools for optimal return, watches
            every liquidity drop in a 10-minute window, and exits before bad debt traps your
            capital.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenConsole}
              className="h-11 px-6 rounded-full bg-[#0071e3] text-[#ffffff] text-[15px] font-medium hover:bg-[#0077ed] transition-colors inline-flex items-center gap-2"
            >
              Open Live Console
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSimulateFromTour}
              className="h-11 px-6 rounded-full bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] text-[15px] font-medium hover:bg-[#e8e8ed] transition-colors inline-flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 text-[#c41e3a]" />
              Trigger 60% Drain Demo
            </button>
          </div>
        </div>
      </section>

      {/* Chapter 2: Cinematic True-Black Apple Pro Band — 3-Stage Autonomous Defense */}
      <section className="bg-[#000000] text-[#f5f5f7] px-4 sm:px-6 py-16 sm:py-24">
        <div className="max-w-[1100px] mx-auto space-y-12">
          <div className="max-w-[680px] space-y-3">
            <h2 className="text-[30px] sm:text-[44px] font-semibold tracking-[-0.025em] leading-[1.08] text-[#ffffff]">
              Built for the minutes that matter.
            </h2>
            <p className="text-[16px] sm:text-[18px] text-[#a1a1a6] leading-[1.5]">
              Multi-transaction exploits and post-hack bank runs unfold in minutes. SentinelYield
              combines off-chain speed with on-chain policy limits.
            </p>
          </div>

          {/* Apple-Style Segmented Stage Switcher */}
          <div className="inline-flex p-1 rounded-full bg-[#161617] border border-[#2c2c2e]">
            {(["detect", "verify", "rescue"] as DefenseStage[]).map((key) => {
              const active = stage === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStage(key)}
                  className={`px-5 py-2 rounded-full text-[14px] font-medium transition-colors ${
                    active ? "bg-[#ffffff] text-[#000000]" : "text-[#a1a1a6] hover:text-[#ffffff]"
                  }`}
                >
                  {STAGES[key].label}
                </button>
              );
            })}
          </div>

          {/* Active Stage Showcase Frame */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 bg-[#161617] border border-[#2c2c2e] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <h3 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] leading-[1.2] text-[#ffffff]">
                  {currentStage.headline}
                </h3>
                <p className="text-[15px] leading-[1.6] text-[#a1a1a6]">{currentStage.body}</p>
              </div>
              <div className="pt-4 border-t border-[#2c2c2e] flex items-center justify-between">
                <span className="text-[13px] text-[#a1a1a6]">{currentStage.metricLabel}</span>
                <span className="text-[16px] font-semibold text-[#2997ff] tabular-nums">
                  {currentStage.metricValue}
                </span>
              </div>
            </div>

            {/* Interactive Capital Preservation Comparison */}
            <div className="lg:col-span-5 bg-[#161617] border border-[#2c2c2e] rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-semibold text-[#ffffff]">
                  Capital Preservation Simulator
                </h3>
                <span className="text-[13px] text-[#a1a1a6] tabular-nums">
                  Principal ${capitalUsdc.toLocaleString()}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <label htmlFor="drain-slider" className="text-[#a1a1a6]">
                    Simulated Pool B Drain Velocity
                  </label>
                  <span className="font-semibold text-[#ffffff] tabular-nums">{drainSimPct}%</span>
                </div>
                <input
                  id="drain-slider"
                  type="range"
                  min={20}
                  max={85}
                  step={5}
                  value={drainSimPct}
                  onChange={(e) => setDrainSimPct(Number(e.target.value))}
                  className="w-full accent-[#2997ff]"
                />
              </div>

              <div className="space-y-3 pt-2">
                <div className="p-4 rounded-lg bg-[#000000] border border-[#2c2c2e] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[14px] text-[#ffffff]">
                    <ShieldCheck className="w-4 h-4 text-[#3fc07a]" />
                    <span>With SentinelYield</span>
                  </div>
                  <span className="text-[18px] font-semibold text-[#3fc07a] tabular-nums">
                    ${drainSimPct >= 50 ? rescuedAmount.toLocaleString() : capitalUsdc.toLocaleString()} safe
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-[#000000] border border-[#2c2c2e] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[14px] text-[#a1a1a6]">
                    <Lock className="w-4 h-4 text-[#e5566f]" />
                    <span>Unprotected LP (Wait &amp; Lose)</span>
                  </div>
                  <span className="text-[18px] font-semibold text-[#e5566f] tabular-nums">
                    $0 left
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 3: Apple-Style Technical Specification Table on #f5f5f7 */}
      <section className="bg-[#f5f5f7] px-4 sm:px-6 py-16 sm:py-20">
        <div className="max-w-[1100px] mx-auto space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-[28px] sm:text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">
                Architecture &amp; Partner Guarantees
              </h2>
              <p className="text-[15px] text-[#5c5c62] mt-1">
                Every safety invariant is verifiable across Ethereum Sepolia and Hedera Testnet.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenConsole}
              className="h-9 px-5 rounded-full bg-[#1d1d1f] text-[#ffffff] text-[13px] font-medium hover:bg-[#333336] transition-colors inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Inspect Live Console
            </button>
          </div>

          <div className="bg-[#ffffff] border border-[#e5e5ea] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-[#e5e5ea] text-[12px] text-[#6e6e73]">
                    <th className="py-3.5 px-6 font-normal">Layer</th>
                    <th className="py-3.5 px-4 font-normal">Integration</th>
                    <th className="py-3.5 px-4 font-normal">Mechanism</th>
                    <th className="py-3.5 px-6 font-normal">On-Chain Guarantee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efeff4]">
                  {SPEC_ROWS.map((row) => (
                    <tr key={row.layer}>
                      <td className="py-4 px-6 font-semibold text-[#1d1d1f]">{row.layer}</td>
                      <td className="py-4 px-4 text-[#0071e3] font-medium">{row.partner}</td>
                      <td className="py-4 px-4 text-[#5c5c62]">{row.mechanism}</td>
                      <td className="py-4 px-6 text-[#1d1d1f]">{row.guarantee}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

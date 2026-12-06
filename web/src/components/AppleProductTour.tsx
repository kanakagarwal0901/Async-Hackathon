"use client";

import React, { useState } from "react";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";

interface AppleProductTourProps {
  rescueDropPct: number | null;
  windowMinutes: number | null;
  fastVelocityDropPct: number | null;
  fastVelocityWindowMin: number | null;
  maxUtilPct: number | null;
  oracleDeviationPct: number | null;
  onOpenProofs: () => void;
}

export function AppleProductTour({
  rescueDropPct,
  windowMinutes,
  fastVelocityDropPct,
  fastVelocityWindowMin,
  maxUtilPct,
  oracleDeviationPct,
  onOpenProofs,
}: AppleProductTourProps) {
  const [sampleAmount, setSampleAmount] = useState<number>(10000);
  const [dropPct, setDropPct] = useState<number>(60);

  const rescuedAmount =
    rescueDropPct != null && dropPct >= rescueDropPct
      ? Math.round(sampleAmount * (1 - dropPct / 100))
      : sampleAmount;

  const rescueLabel = rescueDropPct != null ? `${rescueDropPct}%` : "—";
  const windowLabel = windowMinutes != null ? `${windowMinutes}` : "—";
  const fastDropLabel = fastVelocityDropPct != null ? `${fastVelocityDropPct}%` : "—";
  const fastWinLabel = fastVelocityWindowMin != null ? `${fastVelocityWindowMin}` : "—";
  const utilLabel = maxUtilPct != null ? `${maxUtilPct}%` : "—";
  const oracleLabel = oracleDeviationPct != null ? `${oracleDeviationPct}%` : "—";

  return (
    <section className="mono-card rounded-2xl p-6 sm:p-10 space-y-8 anim-rise anim-d4">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-[620px] space-y-2">
          <h2 className="text-[24px] sm:text-[32px] font-semibold tracking-[-0.03em] leading-tight text-[var(--text)]">
            Why automated protection matters.
          </h2>
          <p className="text-[15px] text-[var(--muted)] leading-relaxed">
            When a lending vault runs into trouble, human investors notice hours too late.
            SentinelYield watches every {windowLabel}-minute window and pulls your funds out the
            moment a vault loses {rescueLabel} of its cash.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenProofs}
          className="group h-9 px-5 rounded-full mono-btn-secondary text-[13px] font-medium inline-flex items-center gap-2 shrink-0 self-start lg:self-auto"
        >
          <span>See Technical Proofs</span>
          <ArrowRight className="w-3.5 h-3.5 cta-arrow" />
        </button>
      </div>

      {/* 3 Simple Steps + Live Interactive Slider */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 grid grid-cols-1 gap-3">
          <div className="p-5 rounded-xl mono-subcard space-y-1.5">
            <div className="text-[14px] font-semibold text-[var(--text)]">
              1. We skip overloaded &amp; mispriced vaults automatically
            </div>
            <p className="text-[13px] text-[var(--muted)]">
              If a vault is over {utilLabel} borrowed or its price feed drifts over {oracleLabel},
              we block it right away so your money never gets stuck.
            </p>
          </div>
          <div className="p-5 rounded-xl mono-subcard space-y-1.5">
            <div className="text-[14px] font-semibold text-[var(--text)]">
              2. Strict safety lock on your funds
            </div>
            <p className="text-[13px] text-[var(--muted)]">
              Smart contract rules guarantee the automated guardian can only move your money between
              approved vaults—never to any stranger.
            </p>
          </div>
          <div className="p-5 rounded-xl mono-subcard space-y-1.5">
            <div className="text-[14px] font-semibold text-[var(--text)]">
              3. Tiered caution exit &amp; full emergency exit
            </div>
            <p className="text-[13px] text-[var(--muted)]">
              A sudden {fastDropLabel} drop in {fastWinLabel} minutes triggers an immediate 100%
              fast-velocity rescue exit before liquidity dries up. A {rescueLabel} drop in{" "}
              {windowLabel} minutes blacklists the pool and logs proof on Hedera.
            </p>
          </div>
        </div>

        {/* Interactive What-If Simulator */}
        <div className="lg:col-span-6 p-6 rounded-xl mono-subcard flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[var(--text)]">
                Try a &ldquo;What If&rdquo; Rescue Scenario
              </h3>
              <div className="inline-flex rounded-full bg-[var(--surface)] border border-[var(--border-subtle)] p-0.5 text-[12px]">
                {[5000, 10000, 25000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSampleAmount(amt)}
                    className={`px-3 py-1 rounded-full tabular-nums transition-colors ${
                      sampleAmount === amt
                        ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    ${(amt / 1000).toFixed(0)}k
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[13px]">
                <label htmlFor="beginner-drain-slider" className="text-[var(--muted)]">
                  Suppose a vault suddenly loses this much cash in {windowLabel} mins:
                </label>
                <span className="font-semibold text-[var(--text)] tabular-nums">{dropPct}%</span>
              </div>
              <input
                id="beginner-drain-slider"
                type="range"
                min={20}
                max={85}
                step={5}
                value={dropPct}
                onChange={(e) => setDropPct(Number(e.target.value))}
                className="w-full mono-slider"
              />
              <p className="text-[12px] text-[var(--muted)]">
                {rescueDropPct == null
                  ? "Loading live emergency threshold from agent policy..."
                  : dropPct >= rescueDropPct
                    ? `At ${dropPct}% loss, our ${rescueLabel} safety alarm fires and pulls your remaining funds out immediately.`
                    : `Below ${rescueLabel}, the vault stays under close watch without panicking on normal withdrawals.`}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="group p-4 rounded-xl bg-[var(--ok-bg)] border border-[var(--ok-border)] flex items-center justify-between gap-3 transition-colors">
              <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[var(--text)]">
                <ShieldCheck className="w-4 h-4 text-[var(--ok-text)] shrink-0 icon-lift" />
                Saved with SentinelYield
              </span>
              <span className="text-[20px] font-semibold text-[var(--ok-text)] tabular-nums whitespace-nowrap shrink-0">
                ${rescuedAmount.toLocaleString()}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[var(--err-bg)] border border-[var(--err-border)] flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[14px] text-[var(--muted)]">
                <Lock className="w-4 h-4 text-[var(--err-text)] shrink-0" />
                Manual Investor (Notices Too Late)
              </span>
              <span className="text-[20px] font-semibold text-[var(--err-text)] tabular-nums whitespace-nowrap shrink-0">
                $0 left
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

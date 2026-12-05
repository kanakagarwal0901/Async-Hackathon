"use client";

import React, { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";

interface AppleProductTourProps {
  onOpenProofs: () => void;
}

export function AppleProductTour({ onOpenProofs }: AppleProductTourProps) {
  const [sampleAmount, setSampleAmount] = useState<number>(10000);
  const [dropPct, setDropPct] = useState<number>(60);

  const rescuedAmount =
    dropPct >= 50 ? Math.round(sampleAmount * (1 - dropPct / 100)) : sampleAmount;

  return (
    <section className="bg-[#000000] text-[#ffffff] rounded-2xl p-6 sm:p-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-[620px] space-y-2">
          <h2 className="text-[26px] sm:text-[34px] font-semibold tracking-[-0.025em] leading-tight">
            Why automated protection matters.
          </h2>
          <p className="text-[15px] text-[#a1a1a6] leading-relaxed">
            When a lending vault runs into trouble, human investors notice hours too late.
            SentinelYield watches every 10-minute window and pulls your funds out the moment a
            vault loses half its cash.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenProofs}
          className="h-9 px-5 rounded-full bg-[#161617] border border-[#2c2c2e] text-[13px] font-medium text-[#ffffff] hover:bg-[#2c2c2e] transition-colors shrink-0 self-start lg:self-auto"
        >
          See Technical Proofs
        </button>
      </div>

      {/* 3 Simple Steps + Live Interactive Slider */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 grid grid-cols-1 gap-3">
          <div className="p-5 rounded-lg bg-[#161617] border border-[#2c2c2e] space-y-1">
            <div className="text-[14px] font-semibold text-[#ffffff]">
              1. We skip overloaded vaults automatically
            </div>
            <p className="text-[13px] text-[#a1a1a6]">
              If a vault is 95%–100% borrowed, there is barely any cash left to withdraw. We block
              those right away so your money never gets trapped.
            </p>
          </div>
          <div className="p-5 rounded-lg bg-[#161617] border border-[#2c2c2e] space-y-1">
            <div className="text-[14px] font-semibold text-[#ffffff]">
              2. Strict safety lock on your funds
            </div>
            <p className="text-[13px] text-[#a1a1a6]">
              Smart contract rules guarantee the automated guardian can only move your money between
              approved vaults—never to any stranger.
            </p>
          </div>
          <div className="p-5 rounded-lg bg-[#161617] border border-[#2c2c2e] space-y-1">
            <div className="text-[14px] font-semibold text-[#ffffff]">
              3. Instant exit if a drain starts
            </div>
            <p className="text-[13px] text-[#a1a1a6]">
              If a vault loses 50% or more of its cash inside 10 minutes, SentinelYield triggers an
              automatic withdrawal before the vault hits zero.
            </p>
          </div>
        </div>

        {/* Interactive What-If Simulator */}
        <div className="lg:col-span-6 p-6 rounded-lg bg-[#161617] border border-[#2c2c2e] flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[#ffffff]">
                Try a &ldquo;What If&rdquo; Rescue Scenario
              </h3>
              <div className="inline-flex rounded-full bg-[#000000] border border-[#2c2c2e] p-0.5 text-[12px]">
                {[5000, 10000, 25000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSampleAmount(amt)}
                    className={`px-3 py-1 rounded-full tabular-nums ${
                      sampleAmount === amt ? "bg-[#ffffff] text-[#000000] font-medium" : "text-[#a1a1a6]"
                    }`}
                  >
                    ${(amt / 1000).toFixed(0)}k
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[13px]">
                <label htmlFor="beginner-drain-slider" className="text-[#a1a1a6]">
                  Suppose a vault suddenly loses this much cash in 10 mins:
                </label>
                <span className="font-semibold text-[#2997ff] tabular-nums">{dropPct}%</span>
              </div>
              <input
                id="beginner-drain-slider"
                type="range"
                min={20}
                max={85}
                step={5}
                value={dropPct}
                onChange={(e) => setDropPct(Number(e.target.value))}
                className="w-full accent-[#2997ff]"
              />
              <p className="text-[12px] text-[#a1a1a6]">
                {dropPct >= 50
                  ? `At ${dropPct}% loss, our 50% safety alarm fires and pulls your remaining funds out immediately.`
                  : `Below 50%, the vault stays under watch without panicking on normal withdrawals.`}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-lg bg-[#000000] border border-[#2c2c2e] flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[14px] text-[#ffffff]">
                <ShieldCheck className="w-4 h-4 text-[#3fc07a] shrink-0" />
                Saved with SentinelYield
              </span>
              <span className="text-[20px] font-semibold text-[#3fc07a] tabular-nums whitespace-nowrap shrink-0">
                ${rescuedAmount.toLocaleString()}
              </span>
            </div>

            <div className="p-4 rounded-lg bg-[#000000] border border-[#2c2c2e] flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[14px] text-[#a1a1a6]">
                <Lock className="w-4 h-4 text-[#e5566f] shrink-0" />
                Manual Investor (Notices Too Late)
              </span>
              <span className="text-[20px] font-semibold text-[#e5566f] tabular-nums whitespace-nowrap shrink-0">
                $0 left
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

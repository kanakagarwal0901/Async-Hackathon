"use client";

import React from "react";
import type { PoolRow } from "@/types/sentinel";

interface AllocationSplitBarProps {
  capitalUsdc: number;
  onChangeCapital: (amount: number) => void;
  pools: PoolRow[];
  weightedApyPct: number;
}

const PRESETS = [5000, 10000, 25000, 50000];

export function AllocationSplitBar({
  capitalUsdc,
  onChangeCapital,
  pools,
  weightedApyPct,
}: AllocationSplitBarProps) {
  const poolA = pools.find((p) => p.poolId === "sepolia-pool-a");
  const poolB = pools.find((p) => p.poolId === "sepolia-pool-b");

  const weightA = poolA?.targetWeightPct ?? 0;
  const weightB = poolB?.targetWeightPct ?? 0;
  const amountA = (capitalUsdc * weightA) / 100;
  const amountB = (capitalUsdc * weightB) / 100;

  const estYearlyUsd = (capitalUsdc * weightedApyPct) / 100;
  const estDailyUsd = estYearlyUsd / 365;

  return (
    <div className="space-y-4">
      {/* Capital Presets + Input */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="principal-input"
            className="block text-[13px] font-medium text-[#1d1d1f]"
          >
            Protected Principal (mUSDC)
          </label>
          <p className="text-[12px] text-[#6e6e73]">
            Adjust capital to preview live risk-adjusted allocation across pools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-full bg-[#f5f5f7] border border-[#e5e5ea]">
            {PRESETS.map((preset) => {
              const selected = capitalUsdc === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeCapital(preset)}
                  className={`px-3 py-1 rounded-full text-[12px] tabular-nums transition-colors ${
                    selected
                      ? "bg-[#ffffff] text-[#1d1d1f] font-medium border border-[#e5e5ea]"
                      : "text-[#5c5c62] hover:text-[#1d1d1f]"
                  }`}
                >
                  ${(preset / 1000).toFixed(0)}k
                </button>
              );
            })}
          </div>

          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[#6e6e73]">
              $
            </span>
            <input
              id="principal-input"
              type="number"
              min={100}
              step={500}
              value={capitalUsdc}
              onChange={(e) => onChangeCapital(Math.max(0, Number(e.target.value)))}
              className="w-28 h-8 pl-6 pr-2.5 text-[13px] tabular-nums bg-[#ffffff] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3]"
            />
          </div>
        </div>
      </div>

      {/* 100% Stacked Bar with 2px seam */}
      <div>
        <div
          className="h-3 w-full rounded-full overflow-hidden bg-[#f0f0f3] flex"
          role="img"
          aria-label={`Capital split: Pool A ${weightA.toFixed(1)}%, Pool B ${weightB.toFixed(1)}%`}
        >
          {weightA > 0 && (
            <div
              style={{ width: `${weightA}%` }}
              className="h-full bg-[#1d1d1f] transition-[width] duration-300"
            />
          )}
          {weightA > 0 && weightB > 0 && <div className="w-[2px] h-full bg-[#ffffff] shrink-0" />}
          {weightB > 0 && (
            <div
              style={{ width: `${weightB}%` }}
              className="h-full bg-[#0071e3] transition-[width] duration-300"
            />
          )}
        </div>

        {/* Allocation & Yield Summary Rows */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[13px]">
          <div className="p-3 rounded-lg bg-[#f5f5f7] space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[12px] text-[#5c5c62]">
              <span className="w-2 h-2 rounded-full bg-[#1d1d1f]" />
              <span>Pool A ({weightA.toFixed(1)}%)</span>
            </div>
            <div className="font-semibold text-[#1d1d1f] tabular-nums">
              ${amountA.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#f5f5f7] space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[12px] text-[#5c5c62]">
              <span className="w-2 h-2 rounded-full bg-[#0071e3]" />
              <span>Pool B ({weightB.toFixed(1)}%)</span>
            </div>
            <div className="font-semibold text-[#1d1d1f] tabular-nums">
              ${amountB.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#f5f5f7] space-y-1">
            <div className="text-[12px] text-[#5c5c62]">Projected Yield</div>
            <div className="font-semibold text-[#1e7e48] tabular-nums">
              +${estYearlyUsd.toFixed(0)}/yr{" "}
              <span className="text-[11px] font-normal text-[#5c5c62]">
                (${estDailyUsd.toFixed(2)}/d)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

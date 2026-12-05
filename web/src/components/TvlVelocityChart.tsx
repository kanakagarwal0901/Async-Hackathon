"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { GUARD_LABELS, type LivePool } from "@/types/sentinel";

interface TopVaultsPreviewProps {
  pools: LivePool[];
  loading: boolean;
  maxUtilPct?: number | null;
  onStakePool: (poolId: string) => void;
  onWithdrawPool: (poolId: string) => void;
  onSeeAll: () => void;
  busyAction: string | null;
}

function formatCash(num: number): string {
  if (!Number.isFinite(num)) return "0";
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

export function TvlVelocityChart({
  pools,
  loading,
  maxUtilPct = null,
  onStakePool,
  onWithdrawPool,
  onSeeAll,
  busyAction,
}: TopVaultsPreviewProps) {
  const featured = [...pools]
    .sort((a, b) => {
      if ((b.userStaked > 0) !== (a.userStaked > 0)) return b.userStaked - a.userStaked;
      if ((a.severity === "CRITICAL") !== (b.severity === "CRITICAL")) {
        return a.severity === "CRITICAL" ? 1 : -1;
      }
      return b.riskAdjustedScore - a.riskAdjustedScore || b.apyBps - a.apyBps;
    })
    .slice(0, 5);

  if (loading && featured.length === 0) {
    return (
      <div className="py-5 text-center text-[14px] text-[#5c5c62]">
        Checking live savings vaults across networks...
      </div>
    );
  }

  if (featured.length === 0) {
    return (
      <div className="py-5 text-center text-[14px] text-[#5c5c62]">
        No vaults loaded yet. Click Refresh Rates at the top right.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="divide-y divide-[#efeff4]">
        {featured.map((pool) => {
          const apyPct = pool.apyBps / 100;
          const fullnessPct = Math.min(100, pool.utilizationBps / 100);
          const isRisky = pool.severity === "CRITICAL" || Boolean(pool.blacklisted);
          const isWarning = pool.severity === "WARNING" && !isRisky;
          const primaryGuard = pool.triggeredGuards?.[0]
            ? GUARD_LABELS[pool.triggeredGuards[0]]
            : null;
          const riskBadgeText = pool.blacklisted
            ? "Paused (Cooldown)"
            : primaryGuard
              ? `Blocked (${primaryGuard})`
              : "Blocked (High Risk)";
          const warnBadgeText =
            pool.withdrawPct === 50
              ? "50% Caution Guard"
              : primaryGuard
                ? `Watch (${primaryGuard})`
                : "Watch Closely";

          return (
            <div
              key={pool.poolId}
              className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-[#1d1d1f]">
                    {pool.symbol} Vault
                  </span>
                  <span className="text-[13px] text-[#5c5c62]">via {pool.protocol}</span>
                  {pool.userStaked > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1d1d1f] text-[#ffffff] text-[12px] font-medium">
                      Your Money Inside
                    </span>
                  )}
                  {isRisky ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff0f2] text-[#c41e3a] text-[12px] font-medium">
                      <ShieldAlert className="w-3 h-3" />
                      {riskBadgeText}
                    </span>
                  ) : isWarning ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fffbeb] text-[#92400e] text-[12px] font-medium">
                      <AlertTriangle className="w-3 h-3" />
                      {warnBadgeText}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#eaf7ef] text-[#1e7e48] text-[12px] font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      Safe
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[13px] text-[#5c5c62] tabular-nums">
                  <span>
                    Cash available: <strong className="text-[#1d1d1f]">{formatCash(pool.availableLiquidity)} {pool.symbol}</strong>
                  </span>
                  {(pool.walletBalance ?? 0) > 0 && (
                    <span className="text-[#0071e3]">
                      In wallet: <strong>{formatWalletBal(pool.walletBalance)} {pool.symbol}</strong>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-2">
                    <span>How full:</span>
                    <span className="w-16 h-1.5 rounded-full bg-[#e8e8ed] overflow-hidden inline-block">
                      <span
                        className={`block h-full ${
                          fullnessPct > (maxUtilPct ?? 100) || isRisky
                            ? "bg-[#c41e3a]"
                            : isWarning || fullnessPct >= 85
                              ? "bg-[#92400e]"
                              : "bg-[#0071e3]"
                        }`}
                        style={{ width: `${fullnessPct}%` }}
                      />
                    </span>
                    <strong className="text-[#1d1d1f]">{fullnessPct.toFixed(0)}%</strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <div className="text-left sm:text-right tabular-nums">
                  <div className="text-[18px] font-semibold text-[#1e7e48]">
                    {apyPct.toFixed(2)}%
                  </div>
                  <div className="text-[12px] text-[#6e6e73]">yearly return</div>
                </div>

                {pool.userStaked > 0 ? (
                  <button
                    type="button"
                    onClick={() => onWithdrawPool(pool.poolId)}
                    disabled={busyAction !== null}
                    className="h-9 px-4 rounded-full border border-[#c41e3a] text-[#c41e3a] bg-[#ffffff] hover:bg-[#fff0f2] text-[13px] font-medium transition-colors disabled:opacity-50"
                  >
                    Withdraw
                  </button>
                ) : pool.stakeSupported && !isRisky ? (
                  <button
                    type="button"
                    onClick={() => onStakePool(pool.poolId)}
                    disabled={busyAction !== null}
                    className="h-9 px-4 rounded-full bg-[#1d1d1f] text-[#ffffff] hover:bg-[#333336] text-[13px] font-medium transition-colors disabled:opacity-50"
                  >
                    Invest
                  </button>
                ) : (
                  <span className="h-9 px-3 inline-flex items-center rounded-full bg-[#f5f5f7] text-[#6e6e73] text-[13px]">
                    {isRisky ? "Blocked" : "View Only"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {pools.length > 5 && (
        <div className="pt-2 border-t border-[#efeff4] flex justify-end">
          <button
            type="button"
            onClick={onSeeAll}
            className="text-[13px] font-medium text-[#0066cc] hover:underline"
          >
            See all {pools.length} vaults &rarr;
          </button>
        </div>
      )}
    </div>
  );
}

"use client";

import React from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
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
      <div className="py-5 text-center text-[14px] text-[var(--muted)]">
        Checking live savings vaults across networks...
      </div>
    );
  }

  if (featured.length === 0) {
    return (
      <div className="py-5 text-center text-[14px] text-[var(--muted)]">
        No vaults loaded yet. Click Refresh at the top right.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="divide-y divide-[var(--rule)]">
        {featured.map((pool, idx) => {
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
              style={{ animationDelay: `${idx * 55}ms` }}
              className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4 anim-rise"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-[var(--text)]">
                    {pool.symbol} Vault
                  </span>
                  <span className="text-[13px] text-[var(--muted)]">via {pool.protocol}</span>
                  {pool.userStaked > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-[12px] font-medium">
                      Your Money Inside
                    </span>
                  )}
                  {isRisky ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-[12px] font-medium">
                      <ShieldAlert className="w-3 h-3" />
                      {riskBadgeText}
                    </span>
                  ) : isWarning ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dashed border-[var(--border-highlight)] text-[var(--text)] text-[12px] font-medium">
                      <AlertTriangle className="w-3 h-3" />
                      {warnBadgeText}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[var(--text)] text-[12px] font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      Safe
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--muted)] tabular-nums">
                  <span>
                    Cash available:{" "}
                    <strong className="text-[var(--text)]">
                      {formatCash(pool.availableLiquidity)} {pool.symbol}
                    </strong>
                  </span>
                  {(pool.walletBalance ?? 0) > 0 && (
                    <span className="text-[var(--text)]">
                      In wallet: <strong>{formatWalletBal(pool.walletBalance)} {pool.symbol}</strong>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-2">
                    <span>How full:</span>
                    <span className="w-16 h-1.5 rounded-full bg-[var(--track)] overflow-hidden inline-block">
                      <span
                        className={`block h-full transition-[width] duration-500 ease-out ${
                          fullnessPct > (maxUtilPct ?? 100) || isRisky
                            ? "bg-[var(--fill)]"
                            : isWarning || fullnessPct >= 85
                              ? "bg-[var(--fill)] opacity-75"
                              : "bg-[var(--fill)] opacity-55"
                        }`}
                        style={{ width: `${fullnessPct}%` }}
                      />
                    </span>
                    <strong className="text-[var(--text)]">{fullnessPct.toFixed(0)}%</strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <div className="text-left sm:text-right tabular-nums">
                  <div className="text-[18px] font-semibold text-[var(--text)]">
                    {apyPct.toFixed(2)}%
                  </div>
                  <div className="text-[12px] text-[var(--faint)]">yearly return</div>
                </div>

                {pool.userStaked > 0 ? (
                  <button
                    type="button"
                    onClick={() => onWithdrawPool(pool.poolId)}
                    disabled={busyAction !== null}
                    className="h-9 px-4 rounded-full border border-[var(--border-highlight)] text-[var(--text)] hover:bg-[var(--btn-primary-bg)] hover:text-[var(--btn-primary-text)] text-[13px] font-medium transition-colors disabled:opacity-45"
                  >
                    Withdraw
                  </button>
                ) : pool.stakeSupported && !isRisky ? (
                  <button
                    type="button"
                    onClick={() => onStakePool(pool.poolId)}
                    disabled={busyAction !== null}
                    className="h-9 px-4 rounded-full mono-btn-primary text-[13px] font-medium disabled:opacity-45"
                  >
                    Invest
                  </button>
                ) : (
                  <span className="h-9 px-3 inline-flex items-center rounded-full bg-[var(--surface-muted)] text-[var(--faint)] text-[13px]">
                    {isRisky ? "Blocked" : "View Only"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {pools.length > 5 && (
        <div className="pt-2 border-t border-[var(--rule)] flex justify-end">
          <button
            type="button"
            onClick={onSeeAll}
            className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text)] hover:underline underline-offset-4"
          >
            <span>See all {pools.length} vaults</span>
            <ArrowRight className="w-3.5 h-3.5 cta-arrow" />
          </button>
        </div>
      )}
    </div>
  );
}

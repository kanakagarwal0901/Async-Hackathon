"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Loader2, Receipt } from "lucide-react";
import type { LedgerRow, PnlSummary } from "@/types/sentinel";

interface HederaLedgerPanelProps {
  ledger: LedgerRow[];
  pnlSummary: PnlSummary | null;
  x402PriceHbar: number | null;
  onRunX402AutoPay: () => void;
  busyAction: string | null;
}

export function HederaLedgerPanel({
  ledger,
  pnlSummary,
  x402PriceHbar,
  onRunX402AutoPay,
  busyAction,
}: HederaLedgerPanelProps) {
  const [filter, setFilter] = useState<"ALL" | "REVENUE" | "COST" | "AUDIT">("ALL");
  const [showAll, setShowAll] = useState(false);

  const revenueHbar = pnlSummary?.totalRevenueHbar ?? 0;
  const costHbar = pnlSummary?.totalCostHbar ?? 0;
  const netProfitHbar = pnlSummary?.netProfitHbar ?? Number((revenueHbar - costHbar).toFixed(4));
  const isProfitable = netProfitHbar > 0;

  const filtered = ledger.filter((row) => {
    if (filter === "REVENUE") return row.amountHbar >= 0;
    if (filter === "COST") return row.amountHbar < 0 && row.kind !== "HCS_AUDIT";
    if (filter === "AUDIT") return row.kind === "HCS_AUDIT";
    return true;
  });

  const visibleRows = showAll ? filtered : filtered.slice(0, 5);

  return (
    <section className="mono-card rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 text-[var(--text)]" />
          </div>
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--text)]">
              Hedera x402 Revenue &amp; Cost Ledger
            </h2>
            <p className="text-[13px] text-[var(--muted)]">
              Counterparty fees earned (+{x402PriceHbar ?? 0.25} HBAR) minus on-chain oracle spend,
              anchored to HCS.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRunX402AutoPay}
          disabled={busyAction !== null}
          className="mono-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {busyAction === "x402" ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Run Paid x402 Check ({x402PriceHbar ?? 0.25} HBAR)
        </button>
      </div>

      {/* 3 crisp white/grey metric boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="mono-subcard rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Revenue Earned</p>
          <p className="text-[20px] font-semibold text-[var(--ok-text)] mt-1 tabular-nums">
            +{revenueHbar.toFixed(4)} HBAR
          </p>
        </div>
        <div className="mono-subcard rounded-xl p-4">
          <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">
            Compute &amp; HCS Spend
          </p>
          <p className="text-[20px] font-semibold text-[var(--err-text)] mt-1 tabular-nums">
            -{costHbar.toFixed(4)} HBAR
          </p>
        </div>
        <div className="mono-subcard rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-[var(--faint)]">Net Profit</p>
            <p
              className={`text-[20px] font-semibold mt-1 tabular-nums ${
                isProfitable ? "text-[var(--ok-text)]" : "text-[var(--text)]"
              }`}
            >
              {netProfitHbar >= 0 ? "+" : ""}
              {netProfitHbar.toFixed(4)} HBAR
            </p>
          </div>
          {pnlSummary?.hcsTopicId && (
            <a
              href={`https://hashscan.io/testnet/topic/${pnlSummary.hcsTopicId}`}
              target="_blank"
              rel="noreferrer"
              className="mono-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium shrink-0"
            >
              HCS {pnlSummary.hcsTopicId} <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Filter pills & account link */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--rule)]">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "REVENUE", "COST", "AUDIT"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer ${
                filter === tab ? "mono-btn-primary" : "mono-btn-secondary"
              }`}
            >
              {tab === "ALL" ? `All (${ledger.length})` : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        {pnlSummary?.hederaAccountId && (
          <a
            href={`https://hashscan.io/testnet/account/${pnlSummary.hederaAccountId}`}
            target="_blank"
            rel="noreferrer"
            className="mono-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium"
          >
            Agent {pnlSummary.hederaAccountId} ({pnlSummary.liveHbarBalance ?? "—"} HBAR){" "}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* White inner rows contrasting against grey canvas */}
      <div className="space-y-2">
        {visibleRows.length === 0 ? (
          <div className="mono-subcard rounded-xl py-8 text-center text-[13px] text-[var(--muted)]">
            No receipts yet — click Run Paid x402 Check above to record a live HashScan roundtrip.
          </div>
        ) : (
          visibleRows.map((row) => (
            <div
              key={row.id}
              className="bg-[var(--surface-solid)] border border-[var(--border-subtle)] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-medium text-[var(--text)] truncate">{row.description}</p>
                <p className="text-[11px] text-[var(--faint)] mt-0.5">{row.status}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`font-semibold tabular-nums ${
                    row.amountHbar >= 0 ? "text-[var(--ok-text)]" : "text-[var(--err-text)]"
                  }`}
                >
                  {row.amountHbar >= 0 ? "+" : ""}
                  {row.amountHbar.toFixed(4)} HBAR
                </span>
                {row.hashscanUrl && (
                  <a
                    href={row.hashscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                  >
                    HashScan <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {filtered.length > 5 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="mono-btn-secondary inline-flex items-center gap-1.5 rounded-xl text-[12px] font-medium px-4 py-1.5 cursor-pointer"
          >
            {showAll ? (
              <>
                Show Fewer <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Show All {filtered.length} Receipts <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}

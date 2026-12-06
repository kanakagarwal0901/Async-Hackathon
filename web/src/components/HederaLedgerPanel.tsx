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
    <section className="card-surface p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Receipt className="w-5 h-5 text-[var(--accent)]" />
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
          className="btn-primary text-[13px] !px-4 !py-2 shrink-0"
        >
          {busyAction === "x402" ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Run Paid x402 Check ({x402PriceHbar ?? 0.25} HBAR)
        </button>
      </div>

      {/* 3 clean P&L summary boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Revenue Earned</p>
          <p className="text-[20px] font-semibold text-[var(--safe)] mt-1 tabular-nums">
            +{revenueHbar.toFixed(4)} HBAR
          </p>
        </div>
        <div className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
            Compute &amp; HCS Spend
          </p>
          <p className="text-[20px] font-semibold text-[var(--danger)] mt-1 tabular-nums">
            -{costHbar.toFixed(4)} HBAR
          </p>
        </div>
        <div className="rounded-xl bg-[var(--bg)] p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Net Profit</p>
            <p
              className={`text-[20px] font-semibold mt-1 tabular-nums ${
                isProfitable ? "text-[var(--safe)]" : "text-[var(--text)]"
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
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline shrink-0"
            >
              HCS {pnlSummary.hcsTopicId} <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Clean filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "REVENUE", "COST", "AUDIT"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                filter === tab
                  ? "bg-[var(--text)] text-[var(--surface)]"
                  : "bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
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
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
          >
            Agent {pnlSummary.hederaAccountId} ({pnlSummary.liveHbarBalance ?? "—"} HBAR){" "}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* Compact ledger rows */}
      <div className="space-y-2">
        {visibleRows.length === 0 ? (
          <div className="rounded-xl bg-[var(--bg)] py-8 text-center text-[13px] text-[var(--muted)]">
            No receipts yet — click Run Paid x402 Check above to record a live HashScan roundtrip.
          </div>
        ) : (
          visibleRows.map((row) => (
            <div
              key={row.id}
              className="rounded-xl bg-[var(--bg)] px-4 py-3 flex items-center justify-between gap-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-medium text-[var(--text)] truncate">{row.description}</p>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">{row.status}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`font-semibold tabular-nums ${
                    row.amountHbar >= 0 ? "text-[var(--safe)]" : "text-[var(--danger)]"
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
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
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
            className="btn-secondary text-[12px] !px-4 !py-1.5"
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

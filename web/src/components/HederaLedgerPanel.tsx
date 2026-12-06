"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { LedgerRow, PnlSummary } from "@/types/sentinel";

interface HederaLedgerPanelProps {
  ledger: LedgerRow[];
  pnlSummary: PnlSummary | null;
  x402PriceHbar?: number | null;
  onRunX402AutoPay: () => void;
  busyAction: string | null;
}

type LedgerFilter = "ALL" | "REVENUE" | "COST" | "AUDIT";

export function HederaLedgerPanel({
  ledger,
  pnlSummary,
  x402PriceHbar,
  onRunX402AutoPay,
  busyAction,
}: HederaLedgerPanelProps) {
  const [filter, setFilter] = useState<LedgerFilter>("ALL");

  const filteredLedger = useMemo(() => {
    if (filter === "ALL") return ledger;
    if (filter === "REVENUE") return ledger.filter((r) => r.kind.includes("REVENUE"));
    if (filter === "COST") return ledger.filter((r) => r.kind.includes("COST"));
    return ledger.filter((r) => r.kind.includes("HCS") || r.kind.includes("AUDIT"));
  }, [ledger, filter]);

  const rev = pnlSummary?.totalRevenueHbar ?? 0;
  const cost = pnlSummary?.totalCostHbar ?? 0;
  const net = pnlSummary?.netProfitHbar ?? 0;
  const totalFlow = rev + cost;
  const revPct = totalFlow > 0 ? (rev / totalFlow) * 100 : 100;

  return (
    <section className="mono-card rounded-2xl overflow-hidden anim-rise anim-d2">
      <div className="px-5 py-4 border-b border-[var(--rule)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[16px] font-semibold text-[var(--text)] tracking-tight">
              Service Earnings &amp; Public Receipts (Hedera x402)
            </h2>
            {pnlSummary?.hcsTopicId && (
              <a
                href={`https://hashscan.io/testnet/topic/${pnlSummary.hcsTopicId}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[12px] text-[var(--text)] hover:underline"
              >
                Topic {pnlSummary.hcsTopicId} <ArrowUpRight className="w-3 h-3" />
              </a>
            )}
          </div>
          <p className="text-[13px] text-[var(--muted)] mt-0.5 tabular-nums">
            {pnlSummary ? (
              <>
                Net Earnings{" "}
                <strong className={pnlSummary.isProfitable ? "text-[var(--ok-text)]" : "text-[var(--err-text)]"}>
                  {net >= 0 ? `+${net.toFixed(4)}` : net.toFixed(4)} HBAR
                </strong>{" "}
                · Fees Earned {rev.toFixed(2)} HBAR · Data Costs {cost.toFixed(4)} HBAR
              </>
            ) : (
              "Shows small service fees earned by the guardian minus its data costs, recorded on Hedera."
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onRunX402AutoPay}
          disabled={busyAction !== null}
          className="h-9 px-4 rounded-full mono-btn-primary text-[13px] font-medium disabled:opacity-45"
        >
          {busyAction === "x402"
            ? "Processing Payment..."
            : typeof x402PriceHbar === "number"
              ? `Run Paid Safety Check (${x402PriceHbar} HBAR)`
              : "Run Paid Safety Check (Live x402)"}
        </button>
      </div>

      <div className="px-5 py-3 border-b border-[var(--rule)] bg-[var(--surface-muted)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "REVENUE", "COST", "AUDIT"] as LedgerFilter[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`px-3 py-1 rounded-full text-[13px] transition-colors ${
                filter === item
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                  : "bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {item === "ALL"
                ? "All Receipts"
                : item === "REVENUE"
                  ? "Fees Earned"
                  : item === "COST"
                    ? "Data Costs"
                    : "Safety Audits"}
            </button>
          ))}
        </div>

        {totalFlow > 0 && (
          <div className="flex items-center gap-3 min-w-[220px]">
            <div className="w-32 h-2 rounded-full overflow-hidden bg-[var(--track)] flex">
              <div
                style={{ width: `${revPct}%` }}
                className="h-full bg-[var(--fill)] transition-[width] duration-500 ease-out"
              />
              <div className="w-[2px] h-full bg-[var(--surface-solid)]" />
              <div
                style={{ width: `${100 - revPct}%` }}
                className="h-full bg-[var(--fill-soft)] opacity-50 transition-[width] duration-500 ease-out"
              />
            </div>
            <span className="text-[12px] text-[var(--muted)] tabular-nums">
              {revPct.toFixed(1)}% kept as profit
            </span>
          </div>
        )}
      </div>

      <div className="divide-y divide-[var(--rule)] max-h-64 overflow-y-auto">
        {filteredLedger.length === 0 ? (
          <div className="px-5 py-6 text-[13px] text-[var(--faint)]">
            {ledger.length === 0
              ? "No receipts recorded yet in this session. Start the local agent on port 4020 to settle live Hedera x402 payments or load historical HCS proofs."
              : "No receipts match the selected filter."}
          </div>
        ) : (
          filteredLedger.map((row) => (
            <div
              key={row.id}
              className="px-5 py-3 flex items-start justify-between gap-4 text-[13px] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <div className="min-w-0">
                <div className="font-medium text-[var(--text)]">{row.description}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--faint)] tabular-nums">
                  <span>{new Date(row.timestamp).toLocaleTimeString()}</span>
                  <span>·</span>
                  <span>{row.status === "SETTLED_ONCHAIN" ? "Verified on Hedera" : "Local log"}</span>
                  {row.hashscanUrl && (
                    <a
                      href={row.hashscanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[var(--text)] underline underline-offset-2"
                    >
                      Public Receipt <ArrowUpRight className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
              <div className="tabular-nums font-medium shrink-0 text-right text-[var(--text)]">
                {row.amountHbar >= 0 ? `+${row.amountHbar.toFixed(4)}` : row.amountHbar.toFixed(4)}{" "}
                <span className="text-[11px] text-[var(--faint)] font-normal">HBAR</span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

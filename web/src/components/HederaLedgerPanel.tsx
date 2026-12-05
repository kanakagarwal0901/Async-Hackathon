"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { BonzoMarket, LedgerRow } from "@/types/sentinel";

interface HederaLedgerPanelProps {
  bonzoMarkets: BonzoMarket[];
  ledger: LedgerRow[];
  revenueHbar: number;
  costHbar: number;
  netHbar: number;
  onRefreshNetwork: () => void;
  onRunX402Scan: () => void;
  busy: boolean;
}

type LedgerFilter = "ALL" | "REVENUE" | "COST" | "AUDIT";

export function HederaLedgerPanel({
  bonzoMarkets,
  ledger,
  revenueHbar,
  costHbar,
  netHbar,
  onRefreshNetwork,
  onRunX402Scan,
  busy,
}: HederaLedgerPanelProps) {
  const [filter, setFilter] = useState<LedgerFilter>("ALL");

  const filteredLedger = useMemo(() => {
    if (filter === "ALL") return ledger;
    if (filter === "REVENUE") return ledger.filter((r) => r.kind.includes("REVENUE"));
    if (filter === "COST") return ledger.filter((r) => r.kind.includes("COST"));
    return ledger.filter((r) => r.kind.includes("HCS"));
  }, [ledger, filter]);

  const totalFlow = Math.max(0.01, revenueHbar + costHbar);
  const revPct = (revenueHbar / totalFlow) * 100;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* Bonzo Finance Hedera Testnet Live Reserves */}
      <section className="lg:col-span-6 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl overflow-hidden flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-[#efeff4] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                Bonzo Finance Live Reserves
              </h2>
              <p className="text-[13px] text-[#5c5c62] mt-0.5">
                Hedera Testnet · DataProvider{" "}
                <code className="font-mono text-[12px] text-[#1d1d1f]">0x121A...b024</code>
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshNetwork}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[13px] font-medium text-[#1d1d1f] transition-colors shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh RPC
            </button>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#e5e5ea] text-[13px] text-[#6e6e73]">
                  <th className="py-2.5 px-5 font-normal">Asset</th>
                  <th className="py-2.5 px-3 font-normal">Token address</th>
                  <th className="py-2.5 px-3 text-right font-normal">Supply APY</th>
                  <th className="py-2.5 px-5 text-right font-normal">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeff4]">
                {bonzoMarkets.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-5 text-[13px] text-[#6e6e73]">
                      Querying Bonzo Finance reserves from Hedera Testnet JSON-RPC...
                    </td>
                  </tr>
                ) : (
                  bonzoMarkets.map((m) => (
                    <tr key={m.tokenAddress}>
                      <td className="py-3.5 px-5 font-medium text-[#1d1d1f]">{m.symbol}</td>
                      <td className="py-3.5 px-3 text-[12px] text-[#6e6e73]">
                        <code className="font-mono">
                          {m.tokenAddress.slice(0, 8)}...{m.tokenAddress.slice(-6)}
                        </code>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#1e7e48]">
                        {m.supplyApyPct.toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-5 text-right tabular-nums text-[#1d1d1f]">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span className="w-12 h-1.5 rounded-full bg-[#f0f0f3] overflow-hidden inline-block">
                            <span
                              className="block h-full bg-[#0071e3]"
                              style={{ width: `${Math.min(100, m.utilizationPct)}%` }}
                            />
                          </span>
                          <span>{m.utilizationPct.toFixed(2)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile 2-line List */}
          <div className="md:hidden divide-y divide-[#efeff4]">
            {bonzoMarkets.length === 0 ? (
              <div className="py-6 px-5 text-[13px] text-[#6e6e73]">
                Querying Bonzo Finance reserves from Hedera Testnet JSON-RPC...
              </div>
            ) : (
              bonzoMarkets.map((m) => (
                <div key={m.tokenAddress} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#1d1d1f]">{m.symbol}</div>
                    <div className="text-[12px] text-[#6e6e73] truncate">
                      <code className="font-mono">
                        {m.tokenAddress.slice(0, 8)}...{m.tokenAddress.slice(-6)}
                      </code>{" "}
                      · Util {m.utilizationPct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="text-[13px] font-medium text-[#1e7e48]">
                      {m.supplyApyPct.toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-[#6e6e73]">Supply APY</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#efeff4] bg-[#fbfbfd] flex items-center justify-between text-[12px] text-[#6e6e73] tabular-nums">
          <span>Hedera Testnet (Chain 296)</span>
          <span>
            {bonzoMarkets.length > 0
              ? `${bonzoMarkets.length} reserves verified`
              : "Connecting to Hashio RPC"}
          </span>
        </div>
      </section>

      {/* Hedera x402 Agent P&L & HCS Immutable Audit Log */}
      <section className="lg:col-span-6 bg-[#ffffff] border border-[#e5e5ea] rounded-2xl overflow-hidden flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-[#efeff4] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                Hedera x402 &amp; HCS Audit Ledger
              </h2>
              <p className="text-[13px] text-[#5c5c62] mt-0.5 tabular-nums">
                Net Profit <strong className="text-[#1e7e48]">+{netHbar.toFixed(4)} HBAR</strong> ·
                Rev {revenueHbar.toFixed(2)} / Cost {costHbar.toFixed(2)}
              </p>
            </div>
            <button
              type="button"
              onClick={onRunX402Scan}
              disabled={busy}
              className="h-8 px-3.5 rounded-full bg-[#1d1d1f] text-[#ffffff] text-[13px] font-medium hover:bg-[#333336] transition-colors disabled:opacity-50"
            >
              Settle x402 Cycle
            </button>
          </div>

          {/* Economics Bar + Filter Chips */}
          <div className="px-5 py-3 border-b border-[#efeff4] bg-[#fbfbfd] space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px] text-[#5c5c62] tabular-nums">
                <span>x402 Revenue vs. Inference/Oracle Cost</span>
                <span>{revPct.toFixed(1)}% margin share</span>
              </div>
              <div className="h-2 w-full rounded-full overflow-hidden bg-[#f0f0f3] flex">
                <div style={{ width: `${revPct}%` }} className="h-full bg-[#1e7e48]" />
                <div className="w-[2px] h-full bg-[#ffffff]" />
                <div style={{ width: `${100 - revPct}%` }} className="h-full bg-[#6e6e73]" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "REVENUE", "COST", "AUDIT"] as LedgerFilter[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={`px-3 py-1 rounded-full text-[13px] transition-colors ${
                    filter === item
                      ? "bg-[#1d1d1f] text-[#ffffff] font-medium"
                      : "bg-[#f0f0f3] text-[#5c5c62] hover:text-[#1d1d1f]"
                  }`}
                >
                  {item === "ALL"
                    ? "All events"
                    : item === "REVENUE"
                    ? "x402 Revenue"
                    : item === "COST"
                    ? "Oracle Costs"
                    : "HCS Audits"}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#efeff4] max-h-[260px] overflow-y-auto">
            {filteredLedger.map((row) => (
              <div
                key={row.id}
                className="px-5 py-3 flex items-start justify-between gap-4 text-[13px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#1d1d1f]">{row.description}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] tabular-nums">
                    <code className="font-mono text-[11px]">{row.kind}</code>
                    <span>·</span>
                    <span>{new Date(row.timestamp).toLocaleTimeString()}</span>
                    {row.hashscanUrl && (
                      <a
                        href={row.hashscanUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#0066cc] hover:underline"
                      >
                        HashScan <ArrowUpRight className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <div
                  className={`tabular-nums font-medium shrink-0 text-right ${
                    row.amountHbar >= 0 ? "text-[#1e7e48]" : "text-[#1d1d1f]"
                  }`}
                >
                  {row.amountHbar >= 0 ? `+${row.amountHbar.toFixed(4)}` : row.amountHbar.toFixed(4)}{" "}
                  <span className="text-[11px] text-[#6e6e73] font-normal">HBAR</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#efeff4] bg-[#fbfbfd] flex items-center justify-between text-[12px] text-[#6e6e73] tabular-nums">
          <span>Showing {filteredLedger.length} ledger events</span>
          <span>ExactHederaScheme v2</span>
        </div>
      </section>
    </div>
  );
}

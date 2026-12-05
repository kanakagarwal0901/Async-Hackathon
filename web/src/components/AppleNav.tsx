"use client";

import React, { useState } from "react";
import { ArrowUpRight, Menu, ShieldCheck, X } from "lucide-react";
import type { WorkspaceTab } from "@/types/sentinel";

interface AppleNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  sepoliaAccount: string;
  sepoliaBalance: string | null;
  hederaAccount: string;
  hederaBalance: string | null;
  onRunX402Scan: () => void;
  busy: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "console", label: "Console" },
  { id: "telemetry", label: "Pool Telemetry" },
  { id: "guardrails", label: "Guardrails & ENSv2" },
  { id: "tour", label: "Product Tour" },
];

export function AppleNav({
  activeTab,
  onSelectTab,
  sepoliaAccount,
  sepoliaBalance,
  hederaAccount,
  hederaBalance,
  onRunX402Scan,
  busy,
}: AppleNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#ffffff] border-b border-[#e5e5ea]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Product Mark + Name */}
        <button
          type="button"
          onClick={() => {
            onSelectTab("console");
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left shrink-0"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M14 2.5L23.5 6.4V13.4C23.5 19.3 19.4 24.3 14 25.9C8.6 24.3 4.5 19.3 4.5 13.4V6.4L14 2.5Z"
              fill="#f5f5f7"
              stroke="#1d1d1f"
              strokeWidth="1.6"
            />
            <path
              d="M8.5 14.2H11.2L13 10.2L15.1 17.6L16.9 14.2H19.5"
              stroke="#0071e3"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight text-[#1d1d1f]">
            SentinelYield
          </span>
        </button>

        {/* Center Navigation (Desktop) */}
        <nav aria-label="Workspace sections" className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`px-3.5 py-1.5 rounded-full text-[13px] transition-colors ${
                  active
                    ? "bg-[#e8e8ed] text-[#1d1d1f] font-medium"
                    : "text-[#5c5c62] hover:text-[#1d1d1f] hover:bg-[#f5f5f7]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Network Proof & Primary Action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 text-[12px] text-[#5c5c62] tabular-nums">
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#1d1d1f] transition-colors"
            >
              <span>Sepolia</span>
              <span className="text-[#1d1d1f] font-medium">
                {sepoliaBalance !== null ? `${sepoliaBalance} ETH` : `${sepoliaAccount.slice(0, 6)}...`}
              </span>
              <ArrowUpRight className="w-3 h-3 text-[#6e6e73]" />
            </a>
            <span aria-hidden="true" className="text-[#d2d2d7]">
              |
            </span>
            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#1d1d1f] transition-colors"
            >
              <span>Hedera</span>
              <span className="text-[#1d1d1f] font-medium">
                {hederaBalance !== null ? `${hederaBalance} HBAR` : hederaAccount}
              </span>
              <ArrowUpRight className="w-3 h-3 text-[#6e6e73]" />
            </a>
          </div>

          <button
            type="button"
            onClick={onRunX402Scan}
            disabled={busy}
            className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-[#1d1d1f] text-[#ffffff] text-[13px] font-medium hover:bg-[#333336] transition-colors disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run x402 Scan
          </button>
        </div>

        {/* Mobile Menu Button */}
        <div className="flex lg:hidden items-center gap-2">
          <button
            type="button"
            onClick={onRunX402Scan}
            disabled={busy}
            className="md:hidden inline-flex items-center h-8 px-3 rounded-full bg-[#1d1d1f] text-[#ffffff] text-[12px] font-medium disabled:opacity-50"
          >
            Scan
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-2 rounded-lg text-[#1d1d1f] hover:bg-[#f5f5f7]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Sheet */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[#e5e5ea] bg-[#ffffff] px-4 py-4 space-y-3">
          <nav aria-label="Mobile workspace sections" className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    onSelectTab(item.id);
                    setMobileOpen(false);
                  }}
                  className={`h-10 px-3 rounded-lg text-[13px] text-left transition-colors ${
                    active
                      ? "bg-[#1d1d1f] text-[#ffffff] font-medium"
                      : "bg-[#f5f5f7] text-[#1d1d1f]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-[#efeff4] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5c5c62]">
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1"
            >
              Sepolia: <span className="font-mono text-[#1d1d1f]">{sepoliaAccount.slice(0, 8)}...</span>
              <ArrowUpRight className="w-3 h-3" />
            </a>
            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1"
            >
              Hedera: <span className="font-mono text-[#1d1d1f]">{hederaAccount}</span>
              <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </header>
  );
}

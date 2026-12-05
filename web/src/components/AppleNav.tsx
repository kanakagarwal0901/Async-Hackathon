"use client";

import React, { useState } from "react";
import { ArrowUpRight, Menu, RefreshCw, X } from "lucide-react";
import type { WorkspaceTab } from "@/types/sentinel";

interface AppleNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  sepoliaAccount: string;
  sepoliaBalance: string | null;
  hederaAccount: string;
  hederaBalance: string | null;
  agentOnline: boolean;
  loadingPools: boolean;
  onRefreshRates: () => void;
  busy: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "vaults", label: "All Vaults" },
  { id: "safety", label: "Safety & Proofs" },
];

export function AppleNav({
  activeTab,
  onSelectTab,
  sepoliaAccount,
  sepoliaBalance,
  hederaAccount,
  hederaBalance,
  agentOnline,
  loadingPools,
  onRefreshRates,
  busy,
}: AppleNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#ffffff] border-b border-[#e5e5ea]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Brand Mark + Plain Status */}
        <button
          type="button"
          onClick={() => {
            onSelectTab("overview");
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left shrink-0"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M14 2.5L23.5 6.4V13.4C23.5 19.3 19.4 24.3 14 25.9C8.6 24.3 4.5 19.3 4.5 13.4V6.4L14 2.5Z"
              fill="#1d1d1f"
            />
            <path
              d="M8.5 14.2H11.2L13 10.2L15.1 17.6L16.9 14.2H19.5"
              stroke="#2997ff"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[16px] font-semibold tracking-tight text-[#1d1d1f]">
            SentinelYield
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
              agentOnline ? "bg-[#eaf7ef] text-[#1e7e48]" : "bg-[#f5f5f7] text-[#5c5c62]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                agentOnline ? "bg-[#1e7e48]" : "bg-[#6e6e73]"
              }`}
            />
            {agentOnline ? "24/7 Guard On" : "Live Rates"}
          </span>
        </button>

        {/* Center Navigation (Desktop) */}
        <nav aria-label="Main sections" className="hidden md:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`px-4 py-1.5 rounded-full text-[13px] transition-colors ${
                  active
                    ? "bg-[#1d1d1f] text-[#ffffff] font-medium"
                    : "text-[#5c5c62] hover:text-[#1d1d1f] hover:bg-[#f5f5f7]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Wallet Summary & Refresh */}
        <div className="hidden sm:flex items-center gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-2 text-[12px] text-[#5c5c62] tabular-nums">
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] transition-colors"
              title="View Ethereum Sepolia wallet"
            >
              <span>ETH: {sepoliaBalance ?? "..."}</span>
              <ArrowUpRight className="w-3 h-3 text-[#6e6e73]" />
            </a>
            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] transition-colors"
              title="View Hedera wallet"
            >
              <span>HBAR: {hederaBalance ?? "..."}</span>
              <ArrowUpRight className="w-3 h-3 text-[#6e6e73]" />
            </a>
          </div>

          <button
            type="button"
            onClick={onRefreshRates}
            disabled={loadingPools || busy}
            className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-[#0071e3] text-[#ffffff] text-[13px] font-medium hover:bg-[#0077ed] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPools ? "animate-spin" : ""}`} />
            Refresh Rates
          </button>
        </div>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={onRefreshRates}
            disabled={loadingPools || busy}
            className="sm:hidden inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#0071e3] text-[#ffffff] text-[12px] font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loadingPools ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-2 rounded-lg text-[#1d1d1f] hover:bg-[#f5f5f7]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#e5e5ea] bg-[#ffffff] px-4 py-4 space-y-3">
          <nav aria-label="Mobile sections" className="grid grid-cols-3 gap-2">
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
                  className={`h-10 px-2 rounded-lg text-[13px] text-center transition-colors ${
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

          <div className="pt-2 border-t border-[#efeff4] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5c5c62] tabular-nums">
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#1d1d1f]"
            >
              Sepolia: {sepoliaBalance ?? "..."} ETH <ArrowUpRight className="w-3 h-3" />
            </a>
            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#1d1d1f]"
            >
              Hedera: {hederaBalance ?? "..."} HBAR <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </header>
  );
}

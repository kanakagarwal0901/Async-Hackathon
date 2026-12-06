"use client";

import React, { useState } from "react";
import { ArrowUpRight, LogOut, Menu, Moon, RefreshCw, Sun, Wallet, X } from "lucide-react";
import type { WorkspaceTab } from "@/types/sentinel";

interface AppleNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  connectedWallet: string | null;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
  sepoliaAccount: string;
  sepoliaBalance: string | null;
  hederaAccount: string;
  hederaBalance: string | null;
  agentOnline: boolean;
  loadingPools: boolean;
  onRefreshRates: () => void;
  busy: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "vaults", label: "All Vaults" },
  { id: "safety", label: "Safety & Proofs" },
  { id: "demo", label: "Live Demo" },
];

export function AppleNav({
  activeTab,
  onSelectTab,
  connectedWallet,
  onConnectWallet,
  onDisconnectWallet,
  sepoliaAccount,
  sepoliaBalance,
  hederaAccount,
  hederaBalance,
  agentOnline,
  loadingPools,
  onRefreshRates,
  busy,
  theme,
  onToggleTheme,
}: AppleNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 mono-glass-header">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Monochrome Brand Mark + Live Watchdog Pill */}
        <button
          type="button"
          onClick={() => {
            onSelectTab("overview");
            setMobileOpen(false);
          }}
          className="group flex items-center gap-2.5 text-left shrink-0"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0 icon-lift"
          >
            <path
              d="M14 2.5L23.5 6.4V13.4C23.5 19.3 19.4 24.3 14 25.9C8.6 24.3 4.5 19.3 4.5 13.4V6.4L14 2.5Z"
              fill="var(--btn-primary-bg)"
            />
            <path
              d="M8.5 14.2H11.2L13 10.2L15.1 17.6L16.9 14.2H19.5"
              stroke="var(--btn-primary-text)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[16px] font-semibold tracking-tight text-[var(--text)]">
            SentinelYield
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
              agentOnline
                ? "status-ok-pill"
                : "bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-[var(--muted)]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                agentOnline
                  ? "bg-[var(--ok-dot)] pulse-dot-mono"
                  : "bg-[var(--faint)]"
              }`}
            />
            {agentOnline ? "24/7 Guard On" : "Live Rates"}
          </span>
        </button>

        {/* Center Navigation Pill Switcher (Desktop) */}
        <nav
          aria-label="Main sections"
          className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`px-4 py-1 rounded-full text-[13px] whitespace-nowrap transition-colors duration-200 ${
                  active
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Wallet, Theme Switch, and Refresh */}
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          {sepoliaAccount && (
            <a
              href={`https://sepolia.etherscan.io/address/${sepoliaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full mono-btn-secondary text-[12px] tabular-nums whitespace-nowrap"
              title="View Ethereum Sepolia wallet"
            >
              <span>ETH: {sepoliaBalance ?? "..."}</span>
              <ArrowUpRight className="w-3 h-3 text-[var(--faint)]" />
            </a>
          )}
          {hederaAccount && (
            <a
              href={`https://hashscan.io/testnet/account/${hederaAccount}`}
              target="_blank"
              rel="noreferrer"
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full mono-btn-secondary text-[12px] tabular-nums whitespace-nowrap"
              title="View Hedera wallet"
            >
              <span>HBAR: {hederaBalance ?? "..."}</span>
              <ArrowUpRight className="w-3 h-3 text-[var(--faint)]" />
            </a>
          )}

          {connectedWallet ? (
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full mono-btn-primary text-[12px] font-medium whitespace-nowrap tabular-nums">
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                {connectedWallet.slice(0, 6)}...{connectedWallet.slice(-4)}
              </span>
              <button
                type="button"
                onClick={onDisconnectWallet}
                aria-label="Disconnect wallet"
                title="Disconnect Wallet"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full status-err-pill text-[12px] font-medium whitespace-nowrap hover:opacity-85 transition-opacity"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Disconnect</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onConnectWallet}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full mono-btn-secondary text-[12px] font-medium whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              Connect Wallet
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshRates}
            disabled={loadingPools || busy}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full mono-btn-primary text-[13px] font-medium whitespace-nowrap disabled:opacity-45"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingPools ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="group inline-flex items-center justify-center w-8 h-8 rounded-full mono-btn-secondary shrink-0"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" />
            ) : (
              <Moon className="w-4 h-4 transition-transform duration-300 group-hover:-rotate-12" />
            )}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-xl text-[var(--text)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Controls (<640px) */}
        <div className="flex sm:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full mono-btn-secondary shrink-0"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          {connectedWallet ? (
            <div className="inline-flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full mono-btn-primary text-[12px] font-medium whitespace-nowrap tabular-nums">
                <Wallet className="w-3.5 h-3.5" />
                {connectedWallet.slice(0, 4)}..
              </span>
              <button
                type="button"
                onClick={onDisconnectWallet}
                aria-label="Disconnect wallet"
                title="Disconnect Wallet"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full status-err-pill hover:opacity-85 transition-opacity shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onConnectWallet}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full mono-btn-secondary text-[12px] font-medium whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              Wallet
            </button>
          )}
          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-2 rounded-xl text-[var(--text)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Tablet & Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-4 space-y-3 anim-rise">
          <nav aria-label="Mobile sections" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                  className={`h-10 px-2 rounded-xl text-[13px] text-center transition-colors ${
                    active
                      ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-medium"
                      : "bg-[var(--surface-muted)] text-[var(--text)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--muted)] tabular-nums">
            <button
              type="button"
              onClick={() => {
                onRefreshRates();
                setMobileOpen(false);
              }}
              className="text-[var(--text)] font-medium underline underline-offset-4"
            >
              Refresh Live Rates
            </button>
            {connectedWallet && (
              <button
                type="button"
                onClick={() => {
                  onDisconnectWallet();
                  setMobileOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full status-err-pill font-medium"
              >
                <LogOut className="w-3 h-3" />
                Disconnect Wallet
              </button>
            )}
            {hederaAccount && (
              <a
                href={`https://hashscan.io/testnet/account/${hederaAccount}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[var(--text)]"
              >
                Hedera: {hederaBalance ?? "..."} HBAR <ArrowUpRight className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

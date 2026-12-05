export type WorkspaceTab = "overview" | "vaults" | "safety";

export interface LivePool {
  poolId: string;
  poolName: string;
  protocol: string;
  symbol: string;
  chain: string;
  address: string;
  tokenAddress: string;
  aTokenAddress?: string;
  decimals: number;
  isActive: boolean;
  isFrozen: boolean;
  stakeSupported: boolean;
  userStaked: number;
  availableLiquidity: number;
  totalAssets: number;
  utilizationBps: number;
  apyBps: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  withdrawPct?: 0 | 50 | 100;
  blacklisted?: boolean;
  triggeredGuards?: string[];
  riskAdjustedScore: number;
  reason: string;
  peakTvlInWindow?: number;
  tvlDropPct?: number;
}

export interface MonitorEvent {
  id: string;
  timestampMs: number;
  type: "SCAN" | "STAKE" | "WITHDRAW" | "ANOMALY_ALERT" | "AUTO_EMERGENCY_EXIT";
  poolId?: string;
  poolName?: string;
  message: string;
  txHash?: string;
  etherscanUrl?: string;
  hcsSequenceNumber?: string;
  hcsHashscanUrl?: string;
}

export interface EnsResolution {
  ensName: string;
  resolvedAddress: string | null;
  universalResolver: string;
  resolvedLive: boolean;
  error?: string;
  records?: {
    agentType: string | null;
    maxTvlDropPct: number | null;
    windowSec: number | null;
    x402Endpoint: string | null;
    bloxchainAccount: string | null;
    hederaAccount: string | null;
    description: string | null;
  };
}

export interface LedgerRow {
  id: string;
  timestamp: string;
  kind: string;
  amountHbar: number;
  description: string;
  status: string;
  hashscanUrl?: string;
}

export interface PnlSummary {
  totalRevenueHbar: number;
  totalCostHbar: number;
  netProfitHbar: number;
  isProfitable: boolean;
}

export interface GuardrailTrace {
  kind: "ALLOWED" | "REJECTED";
  title: string;
  detail: string;
  etherscanUrl?: string;
  timestamp: string;
}

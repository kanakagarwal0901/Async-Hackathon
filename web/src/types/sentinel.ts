export type WorkspaceTab = "overview" | "vaults" | "safety";

export type TriggeredGuardId =
  | "TIER_1_FAST_VELOCITY"
  | "TIER_2_SUSTAINED_DRAIN"
  | "TIER_3_HARD_CATASTROPHE"
  | "GUARD_4_LIQUIDITY_CRUNCH"
  | "GUARD_5_ORACLE_DEVIATION"
  | "RESERVE_FROZEN_OR_INACTIVE"
  | "BLACKLISTED";

export interface RiskPolicy {
  fastVelocityDropPct: number;
  fastVelocityWindowMs: number;
  fastVelocityMaxBlocks: number;
  fastVelocityUtilThresholdBps: number;
  sustainedDrainDropPct: number;
  maxTvlDropPct: number;
  windowMs: number;
  maxUtilizationBps: number;
  cashCrunchDropPct: number;
  cashCrunchWindowMs: number;
  maxOracleDeviationPct: number;
}

export interface AgentCapabilities {
  bloxchainOnChainReady: boolean;
  hederaX402Ready: boolean;
  realStakerReady: boolean;
  monitorActive: boolean;
}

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
  triggeredGuards?: TriggeredGuardId[];
  riskAdjustedScore: number;
  reason: string;
  peakTvlInWindow?: number;
  tvlDropPct?: number;
  tvlDropPct2m?: number;
  cashDropPct5m?: number;
  oracleDeviationPct?: number;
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

export interface BlacklistedPoolEntry {
  poolId: string;
  reason: string;
  timestampMs: number;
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
  txId?: string;
  hashscanUrl?: string;
}

export interface PnlSummary {
  hederaAccountId: string;
  hcsTopicId: string | null;
  liveHbarBalance: string | null;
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

export const GUARD_LABELS: Record<TriggeredGuardId, string> = {
  TIER_1_FAST_VELOCITY: "Sudden 2m drop (Tier 1)",
  TIER_2_SUSTAINED_DRAIN: "Steady 10m drain (Tier 2)",
  TIER_3_HARD_CATASTROPHE: "Major 50% crash (Tier 3)",
  GUARD_4_LIQUIDITY_CRUNCH: "Cash crunch / >92% full",
  GUARD_5_ORACLE_DEVIATION: "Price feed mismatch",
  RESERVE_FROZEN_OR_INACTIVE: "Vault frozen / paused",
  BLACKLISTED: "Blocked for safety",
};

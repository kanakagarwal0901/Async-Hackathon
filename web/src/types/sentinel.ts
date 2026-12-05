export type WorkspaceTab = "console" | "telemetry" | "guardrails" | "tour";

export interface PoolRow {
  poolId: string;
  poolName: string;
  chain: string;
  address: string;
  apyBps: number;
  availableLiquidity: number;
  peakTvlInWindow: number;
  utilizationBps: number;
  tvlDropPct: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  targetWeightPct: number;
  targetAmount: number;
  reason: string;
}

export interface BonzoMarket {
  symbol: string;
  tokenAddress: string;
  supplyApyPct: number;
  utilizationPct: number;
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

export interface GuardrailTrace {
  kind: "ALLOWED" | "REJECTED";
  title: string;
  detail: string;
  selector: string;
  target: string;
  timestamp: string;
}

export interface TvlPoint {
  minuteOffset: string;
  poolA: number;
  poolB: number;
}

export const INITIAL_POOLS: PoolRow[] = [
  {
    poolId: "sepolia-pool-a",
    poolName: "Safe Yield Lending Pool (Pool A)",
    chain: "Sepolia",
    address: "Whitelisted via Bloxchain",
    apyBps: 680,
    availableLiquidity: 20000,
    peakTvlInWindow: 20000,
    utilizationBps: 3200,
    tvlDropPct: 0,
    severity: "SAFE",
    targetWeightPct: 31.9,
    targetAmount: 3190,
    reason: "Healthy liquidity and stable utilization",
  },
  {
    poolId: "sepolia-pool-b",
    poolName: "High-Yield Variable Pool (Pool B)",
    chain: "Sepolia",
    address: "Whitelisted via Bloxchain",
    apyBps: 1450,
    availableLiquidity: 20000,
    peakTvlInWindow: 20000,
    utilizationBps: 4500,
    tvlDropPct: 0,
    severity: "SAFE",
    targetWeightPct: 68.1,
    targetAmount: 6810,
    reason: "Healthy liquidity and stable utilization",
  },
];

export const BASELINE_TVL_SERIES: TvlPoint[] = [
  { minuteOffset: "-10m", poolA: 18600, poolB: 21400 },
  { minuteOffset: "-8m", poolA: 18950, poolB: 20950 },
  { minuteOffset: "-6m", poolA: 19300, poolB: 20650 },
  { minuteOffset: "-4m", poolA: 19650, poolB: 20300 },
  { minuteOffset: "-2m", poolA: 19880, poolB: 20120 },
  { minuteOffset: "Now", poolA: 20000, poolB: 20000 },
];

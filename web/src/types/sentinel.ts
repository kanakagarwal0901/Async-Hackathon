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
  selector?: string;
  target?: string;
  etherscanUrl?: string;
  timestamp: string;
}

export interface TvlPoint {
  minuteOffset: string;
  poolA: number;
  poolB: number;
}

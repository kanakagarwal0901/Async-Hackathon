import { createPublicClient, defineChain, http, parseAbi } from "viem";

const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 8 },
  rpcUrls: {
    default: { http: ["https://testnet.hashio.io/api"] },
  },
});

// Verified Bonzo Finance Testnet Protocol Data Provider (from bonzo.finance / hak-bonzo-plugin)
export const BONZO_DATA_PROVIDER_TESTNET =
  "0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024" as const;

const DATA_PROVIDER_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveData(address asset) view returns (uint256 availableLiquidity, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

export interface BonzoMarket {
  symbol: string;
  tokenAddress: string;
  availableLiquidityRaw: string;
  totalDebtRaw: string;
  utilizationBps: number;
  supplyApyBps: number;
  source: "bonzo-hedera-testnet";
}

/**
 * Fetches live lending pool metrics from Bonzo Finance on Hedera Testnet.
 */
export async function fetchBonzoTestnetMarkets(): Promise<{
  live: boolean;
  markets: BonzoMarket[];
  error?: string;
}> {
  try {
    const client = createPublicClient({
      chain: hederaTestnet,
      transport: http("https://testnet.hashio.io/api", { timeout: 6000 }),
    });

    const tokens = await client.readContract({
      address: BONZO_DATA_PROVIDER_TESTNET,
      abi: DATA_PROVIDER_ABI,
      functionName: "getAllReservesTokens",
    });

    const topTokens = tokens.slice(0, 4);
    const markets: BonzoMarket[] = [];

    for (const token of topTokens) {
      const data = await client.readContract({
        address: BONZO_DATA_PROVIDER_TESTNET,
        abi: DATA_PROVIDER_ABI,
        functionName: "getReserveData",
        args: [token.tokenAddress],
      });

      const available = data[0];
      const stableDebt = data[1];
      const variableDebt = data[2];
      const liquidityRateRay = data[3]; // 1e27 ray

      const totalDebt = stableDebt + variableDebt;
      const total = available + totalDebt;
      const utilizationBps = total > 0n ? Number((totalDebt * 10_000n) / total) : 0;

      // Convert ray (1e27) APR to basis points (10000 = 100%)
      const supplyApyBps = Number((liquidityRateRay * 10_000n) / 10n ** 27n);

      markets.push({
        symbol: token.symbol,
        tokenAddress: token.tokenAddress,
        availableLiquidityRaw: available.toString(),
        totalDebtRaw: totalDebt.toString(),
        utilizationBps,
        supplyApyBps,
        source: "bonzo-hedera-testnet",
      });
    }

    return { live: true, markets };
  } catch (err) {
    return {
      live: false,
      markets: [],
      error: err instanceof Error ? err.message : "Failed to reach Bonzo Testnet RPC",
    };
  }
}
